-- =============================================================================
-- Phase 1 — Foundation
--   * roles & memberships (super admin / association admin / org admin
--     [= point person] / report viewer)
--   * associations, organizations (minimal — later phases add columns)
--   * profiles (1:1 with auth.users)
--   * append-only audit log, written by triggers
--   * RLS on every table; access helpers live in the non-exposed `private` schema
-- =============================================================================

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Types
-- -----------------------------------------------------------------------------
create type public.app_role as enum (
  'super_admin',        -- our consulting team (platform scope)
  'association_admin',  -- association staff (association scope)
  'org_admin',          -- organization point person (organization scope)
  'report_viewer'       -- may view the released report (organization scope)
);

-- -----------------------------------------------------------------------------
-- Generic helpers
-- -----------------------------------------------------------------------------
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Tables
-- -----------------------------------------------------------------------------
create table public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  email      text not null,
  full_name  text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.profiles is 'One row per auth user; created by trigger on auth.users.';

create table public.associations (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(trim(name)) > 0),
  slug       text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  branding   jsonb not null default '{}'::jsonb,   -- logo url, colors, landing copy
  settings   jsonb not null default '{}'::jsonb,   -- e.g. min group sizes
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.organizations (
  id             uuid primary key default gen_random_uuid(),
  association_id uuid not null references public.associations (id) on delete restrict,
  name           text not null check (length(trim(name)) > 0),
  -- Phase 3 adds: member_ref, normalized_name, enrollment_seq, tier_id,
  -- amount_due_cents, payment_status, status, ...
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index organizations_association_id_idx on public.organizations (association_id);

create table public.memberships (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users (id) on delete cascade,
  role            public.app_role not null,
  association_id  uuid references public.associations (id) on delete cascade,
  organization_id uuid references public.organizations (id) on delete cascade,
  created_at      timestamptz not null default now(),
  created_by      uuid references auth.users (id) on delete set null,
  -- the scope columns must match the role
  constraint memberships_scope_matches_role check (
       (role = 'super_admin'       and association_id is null     and organization_id is null)
    or (role = 'association_admin' and association_id is not null and organization_id is null)
    or (role in ('org_admin', 'report_viewer')
                                   and association_id is null     and organization_id is not null)
  ),
  constraint memberships_unique unique nulls not distinct (user_id, role, association_id, organization_id)
);
create index memberships_user_id_idx         on public.memberships (user_id);
create index memberships_association_id_idx  on public.memberships (association_id);
create index memberships_organization_id_idx on public.memberships (organization_id);
-- NOTE (AGENTS.md §12 Q1): multiple org_admins per organization are allowed by
-- the schema; whether the product allows it is still an open question.

create table public.audit_log (
  id              bigint generated always as identity primary key,
  at              timestamptz not null default now(),
  actor_user_id   uuid,          -- auth.uid(); null = system / service key / direct DB
  actor_role      text,          -- JWT role claim (authenticated, service_role) or null
  action          text not null, -- insert | update | delete | <semantic action name>
  entity          text not null, -- table name
  entity_id       text,
  association_id  uuid,
  organization_id uuid,
  before          jsonb,
  after           jsonb
);
create index audit_log_at_idx     on public.audit_log (at desc);
create index audit_log_entity_idx on public.audit_log (entity, entity_id);
create index audit_log_actor_idx  on public.audit_log (actor_user_id);

-- -----------------------------------------------------------------------------
-- updated_at triggers
-- -----------------------------------------------------------------------------
create trigger profiles_set_updated_at      before update on public.profiles
  for each row execute function private.set_updated_at();
create trigger associations_set_updated_at  before update on public.associations
  for each row execute function private.set_updated_at();
create trigger organizations_set_updated_at before update on public.organizations
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- Profiles: keep in sync with auth.users
-- -----------------------------------------------------------------------------
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

create or replace function private.handle_user_email_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles set email = new.email where id = new.id;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function private.handle_user_email_change();

-- -----------------------------------------------------------------------------
-- Audit log: row-change trigger + append-only guard
-- -----------------------------------------------------------------------------
create or replace function private.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_after  jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  v_row    jsonb := coalesce(v_after, v_before);
begin
  if tg_op = 'UPDATE' and v_before = v_after then
    return null;
  end if;

  insert into public.audit_log
    (actor_user_id, actor_role, action, entity, entity_id,
     association_id, organization_id, before, after)
  values (
    auth.uid(),
    auth.jwt() ->> 'role',
    lower(tg_op),
    tg_table_name,
    v_row ->> 'id',
    case when tg_table_name = 'associations'  then (v_row ->> 'id')::uuid
         else (v_row ->> 'association_id')::uuid end,
    case when tg_table_name = 'organizations' then (v_row ->> 'id')::uuid
         else (v_row ->> 'organization_id')::uuid end,
    v_before,
    v_after
  );
  return null;
end;
$$;

create trigger associations_audit  after insert or update or delete on public.associations
  for each row execute function private.audit_row_change();
create trigger organizations_audit after insert or update or delete on public.organizations
  for each row execute function private.audit_row_change();
create trigger memberships_audit   after insert or update or delete on public.memberships
  for each row execute function private.audit_row_change();

create or replace function private.audit_log_is_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'audit_log is append-only';
end;
$$;

create trigger audit_log_no_update_delete
  before update or delete on public.audit_log
  for each row execute function private.audit_log_is_append_only();
create trigger audit_log_no_truncate
  before truncate on public.audit_log
  for each statement execute function private.audit_log_is_append_only();

-- -----------------------------------------------------------------------------
-- Access helpers (SECURITY DEFINER so RLS policies can read memberships
-- without recursing into memberships' own policies). Not exposed via the API:
-- the `private` schema is not in PostgREST's exposed schemas.
-- -----------------------------------------------------------------------------
create or replace function private.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.user_id = (select auth.uid())
      and m.role = 'super_admin'
  );
$$;

create or replace function private.is_association_admin(p_association_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.user_id = (select auth.uid())
      and m.role = 'association_admin'
      and m.association_id = p_association_id
  );
$$;

-- p_roles null = any organization-scoped role
create or replace function private.has_org_role(
  p_organization_id uuid,
  p_roles public.app_role[] default null
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.user_id = (select auth.uid())
      and m.organization_id = p_organization_id
      and (p_roles is null or m.role = any (p_roles))
  );
$$;

-- true if the user belongs to any organization in the association
-- (lets org users read their association's name/branding)
create or replace function private.has_org_in_association(p_association_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.memberships m
    join public.organizations o on o.id = m.organization_id
    where m.user_id = (select auth.uid())
      and o.association_id = p_association_id
  );
$$;

revoke all on all functions in schema private from public, anon;
grant execute on function
  private.is_super_admin(),
  private.is_association_admin(uuid),
  private.has_org_role(uuid, public.app_role[]),
  private.has_org_in_association(uuid)
to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Table privileges (defense in depth on top of RLS)
-- -----------------------------------------------------------------------------
revoke all on public.profiles, public.associations, public.organizations,
              public.memberships, public.audit_log
  from anon;

-- profiles: rows are created by trigger; users may only change their name
revoke insert, update, delete on public.profiles from authenticated;
grant update (full_name) on public.profiles to authenticated;

-- audit_log: written only by triggers / server; read by super admins
revoke insert, update, delete, truncate on public.audit_log from authenticated;
revoke update, delete, truncate on public.audit_log from service_role;

-- -----------------------------------------------------------------------------
-- Row Level Security
-- -----------------------------------------------------------------------------
alter table public.profiles      enable row level security;
alter table public.associations  enable row level security;
alter table public.organizations enable row level security;
alter table public.memberships   enable row level security;
alter table public.audit_log     enable row level security;

-- profiles
create policy "profiles: read own or super admin" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select private.is_super_admin()));

create policy "profiles: update own" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- associations
create policy "associations: read" on public.associations
  for select to authenticated
  using (
    (select private.is_super_admin())
    or private.is_association_admin(id)
    or private.has_org_in_association(id)
  );

create policy "associations: super admin insert" on public.associations
  for insert to authenticated
  with check ((select private.is_super_admin()));

create policy "associations: super admin update" on public.associations
  for update to authenticated
  using ((select private.is_super_admin()))
  with check ((select private.is_super_admin()));

create policy "associations: super admin delete" on public.associations
  for delete to authenticated
  using ((select private.is_super_admin()));

-- organizations
create policy "organizations: read" on public.organizations
  for select to authenticated
  using (
    (select private.is_super_admin())
    or private.is_association_admin(association_id)
    or private.has_org_role(id)
  );

create policy "organizations: super admin insert" on public.organizations
  for insert to authenticated
  with check ((select private.is_super_admin()));

create policy "organizations: super admin update" on public.organizations
  for update to authenticated
  using ((select private.is_super_admin()))
  with check ((select private.is_super_admin()));

create policy "organizations: super admin delete" on public.organizations
  for delete to authenticated
  using ((select private.is_super_admin()));

-- memberships
create policy "memberships: read" on public.memberships
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.is_super_admin())
    or (association_id is not null and private.is_association_admin(association_id))
    or (organization_id is not null
        and private.has_org_role(organization_id, array['org_admin']::public.app_role[]))
  );

-- Phase 1: only super admins change memberships. (Phase 4: point people
-- manage report_viewer memberships via a server action.)
create policy "memberships: super admin insert" on public.memberships
  for insert to authenticated
  with check ((select private.is_super_admin()));

create policy "memberships: super admin update" on public.memberships
  for update to authenticated
  using ((select private.is_super_admin()))
  with check ((select private.is_super_admin()));

create policy "memberships: super admin delete" on public.memberships
  for delete to authenticated
  using ((select private.is_super_admin()));

-- audit_log
create policy "audit_log: super admin read" on public.audit_log
  for select to authenticated
  using ((select private.is_super_admin()));
