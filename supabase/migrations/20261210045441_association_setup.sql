-- =============================================================================
-- Phase 2 — Association setup
--   * member database imports (history) + imported members (all raw columns)
--   * pricing tiers per association (ordered; max_orgs null = unlimited)
--   * email outbox (all app email is recorded; delivered when Resend is set up)
--   * storage buckets: branding (public logos), member-imports (private files)
-- =============================================================================

create extension if not exists pg_trgm with schema extensions;

-- -----------------------------------------------------------------------------
-- Member database imports
-- -----------------------------------------------------------------------------
create type public.member_import_status as enum ('pending_mapping', 'completed', 'superseded', 'failed');

create table public.association_member_imports (
  id             uuid primary key default gen_random_uuid(),
  association_id uuid not null references public.associations (id) on delete cascade,
  file_name      text not null,
  storage_path   text not null,
  status         public.member_import_status not null default 'pending_mapping',
  headers        text[] not null default '{}',
  column_mapping jsonb,
  row_count      integer not null default 0,
  skipped_count  integer not null default 0,
  error          text,
  uploaded_by    uuid references auth.users (id) on delete set null,
  created_at     timestamptz not null default now(),
  completed_at   timestamptz
);
create index association_member_imports_assoc_idx
  on public.association_member_imports (association_id, created_at desc);

create table public.association_members (
  id              uuid primary key default gen_random_uuid(),
  association_id  uuid not null references public.associations (id) on delete cascade,
  import_id       uuid not null references public.association_member_imports (id) on delete cascade,
  org_name        text not null,
  normalized_name text not null,
  member_id       text,
  email_domain    text,
  contact_name    text,
  contact_email   text,
  raw             jsonb not null default '{}'::jsonb,  -- every column from the sheet (§4)
  created_at      timestamptz not null default now()
);
create index association_members_import_idx on public.association_members (import_id);
create index association_members_assoc_idx on public.association_members (association_id);
create index association_members_member_id_idx on public.association_members (association_id, lower(member_id));
create index association_members_domain_idx on public.association_members (association_id, email_domain);
create index association_members_name_trgm_idx
  on public.association_members using gin (normalized_name extensions.gin_trgm_ops);

-- Only one current (completed) import per association
create unique index association_member_imports_one_current
  on public.association_member_imports (association_id) where status = 'completed';

-- -----------------------------------------------------------------------------
-- Pricing tiers
-- -----------------------------------------------------------------------------
create table public.pricing_tiers (
  id             uuid primary key default gen_random_uuid(),
  association_id uuid not null references public.associations (id) on delete cascade,
  sort_order     integer not null check (sort_order >= 1),
  label          text not null check (length(trim(label)) > 0),
  max_orgs       integer check (max_orgs is null or max_orgs > 0),  -- null = unlimited
  price_cents    integer not null check (price_cents >= 0),
  currency       text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint pricing_tiers_order_unique unique (association_id, sort_order) deferrable initially deferred
);
create trigger pricing_tiers_set_updated_at before update on public.pricing_tiers
  for each row execute function private.set_updated_at();
create trigger pricing_tiers_audit after insert or update or delete on public.pricing_tiers
  for each row execute function private.audit_row_change();
create trigger association_member_imports_audit after insert or update or delete on public.association_member_imports
  for each row execute function private.audit_row_change();

/**
 * Replace an association's tier list atomically (reorder-safe thanks to the
 * deferred unique constraint). SECURITY INVOKER: RLS applies, so only super
 * admins succeed. p_tiers = [{id?, label, max_orgs, price_cents, currency}]
 * in order. Tiers omitted from the list are deleted (fails if referenced).
 */
create or replace function public.save_pricing_tiers(p_association_id uuid, p_tiers jsonb)
returns setof public.pricing_tiers
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_tier jsonb;
  v_order integer := 0;
  v_keep uuid[] := '{}';
  v_id uuid;
begin
  if not private.is_super_admin() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if jsonb_typeof(p_tiers) <> 'array' or jsonb_array_length(p_tiers) = 0 then
    raise exception 'at least one tier is required';
  end if;

  for v_tier in select * from jsonb_array_elements(p_tiers) loop
    v_order := v_order + 1;
    v_id := nullif(v_tier ->> 'id', '')::uuid;
    if v_id is not null and exists (
      select 1 from public.pricing_tiers t where t.id = v_id and t.association_id = p_association_id
    ) then
      update public.pricing_tiers set
        sort_order  = v_order,
        label       = v_tier ->> 'label',
        max_orgs    = nullif(v_tier ->> 'max_orgs', '')::integer,
        price_cents = (v_tier ->> 'price_cents')::integer,
        currency    = coalesce(nullif(v_tier ->> 'currency', ''), 'USD')
      where id = v_id;
    else
      insert into public.pricing_tiers (association_id, sort_order, label, max_orgs, price_cents, currency)
      values (
        p_association_id, v_order, v_tier ->> 'label',
        nullif(v_tier ->> 'max_orgs', '')::integer,
        (v_tier ->> 'price_cents')::integer,
        coalesce(nullif(v_tier ->> 'currency', ''), 'USD')
      )
      returning id into v_id;
    end if;
    v_keep := v_keep || v_id;
  end loop;

  delete from public.pricing_tiers
  where association_id = p_association_id and not (id = any (v_keep));

  return query
    select * from public.pricing_tiers where association_id = p_association_id order by sort_order;
end;
$$;
revoke all on function public.save_pricing_tiers(uuid, jsonb) from public, anon;
grant execute on function public.save_pricing_tiers(uuid, jsonb) to authenticated;

-- -----------------------------------------------------------------------------
-- Email outbox
-- -----------------------------------------------------------------------------
create type public.email_status as enum ('queued', 'sent', 'suppressed', 'failed');

create table public.email_outbox (
  id              uuid primary key default gen_random_uuid(),
  created_at      timestamptz not null default now(),
  template        text not null,
  to_email        text not null,
  subject         text not null,
  html            text not null,
  text_body       text,
  status          public.email_status not null default 'queued',
  status_reason   text,
  provider_id     text,
  sent_at         timestamptz,
  association_id  uuid references public.associations (id) on delete set null,
  organization_id uuid references public.organizations (id) on delete set null,
  created_by      uuid references auth.users (id) on delete set null
);
create index email_outbox_created_idx on public.email_outbox (created_at desc);
create index email_outbox_status_idx on public.email_outbox (status) where status = 'queued';

-- -----------------------------------------------------------------------------
-- Grants (explicit; never anon)
-- -----------------------------------------------------------------------------
grant select, insert, update, delete on public.association_member_imports to authenticated, service_role;
grant select, insert, update, delete on public.association_members        to authenticated, service_role;
grant select, insert, update, delete on public.pricing_tiers              to authenticated, service_role;
grant select on public.email_outbox to authenticated;
grant select, insert, update on public.email_outbox to service_role;

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.association_member_imports enable row level security;
alter table public.association_members        enable row level security;
alter table public.pricing_tiers              enable row level security;
alter table public.email_outbox               enable row level security;

-- Member DB: super admins manage; association admins may read their own
-- association's list (they help verify sign-ups, §2).
create policy "member imports: read" on public.association_member_imports
  for select to authenticated
  using ((select private.is_super_admin()) or private.is_association_admin(association_id));
create policy "member imports: super admin write" on public.association_member_imports
  for all to authenticated
  using ((select private.is_super_admin()))
  with check ((select private.is_super_admin()));

create policy "members: read" on public.association_members
  for select to authenticated
  using ((select private.is_super_admin()) or private.is_association_admin(association_id));
create policy "members: super admin write" on public.association_members
  for all to authenticated
  using ((select private.is_super_admin()))
  with check ((select private.is_super_admin()));

-- Pricing: super admins manage; association admins read their own.
create policy "tiers: read" on public.pricing_tiers
  for select to authenticated
  using ((select private.is_super_admin()) or private.is_association_admin(association_id));
create policy "tiers: super admin write" on public.pricing_tiers
  for all to authenticated
  using ((select private.is_super_admin()))
  with check ((select private.is_super_admin()));

-- Outbox: super admins read; writes only by the server (service role).
create policy "outbox: super admin read" on public.email_outbox
  for select to authenticated
  using ((select private.is_super_admin()));

-- -----------------------------------------------------------------------------
-- Storage
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('branding', 'branding', true, 2097152,
   array['image/png', 'image/jpeg', 'image/svg+xml', 'image/webp']),
  ('member-imports', 'member-imports', false, 10485760,
   array['text/csv', 'application/vnd.ms-excel', 'text/plain',
         'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
         'application/octet-stream'])
on conflict (id) do nothing;

create policy "branding: super admin write" on storage.objects
  for all to authenticated
  using (bucket_id = 'branding' and (select private.is_super_admin()))
  with check (bucket_id = 'branding' and (select private.is_super_admin()));

create policy "member-imports: super admin all" on storage.objects
  for all to authenticated
  using (bucket_id = 'member-imports' and (select private.is_super_admin()))
  with check (bucket_id = 'member-imports' and (select private.is_super_admin()));
