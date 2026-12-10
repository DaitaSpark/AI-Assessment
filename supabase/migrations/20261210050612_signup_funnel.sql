-- =============================================================================
-- Phase 3 — Sign-up funnel
--   * signups (every submission, with verification + review outcome)
--   * organizations gain enrollment / tier / payment columns
--   * match_signup_member(): membership verification (exact / member id /
--     fuzzy trigram / email domain). Fuzzy is NEVER auto-approved (§4).
--   * enroll_signup(): race-safe duplicate check + sequence + tier (§5)
--   * set_payment_status(): manual payment status; paid/waived releases hold (§6)
--   * audit trigger learns `app.actor_id` so service-role RPCs record the actor
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Audit: actor from JWT, or from app.actor_id set by trusted server RPCs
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
  v_actor  uuid  := coalesce(auth.uid(), nullif(current_setting('app.actor_id', true), '')::uuid);
begin
  if tg_op = 'UPDATE' and v_before = v_after then
    return null;
  end if;

  insert into public.audit_log
    (actor_user_id, actor_role, action, entity, entity_id,
     association_id, organization_id, before, after)
  values (
    v_actor,
    coalesce(auth.jwt() ->> 'role', case when v_actor is not null then 'server' end),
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

-- -----------------------------------------------------------------------------
-- Types
-- -----------------------------------------------------------------------------
create type public.payment_status as enum ('not_required', 'awaiting_approval', 'invoice_sent', 'paid', 'waived');
create type public.payment_method as enum ('invoice', 'card');
create type public.org_status as enum ('awaiting_payment', 'active', 'inactive');
create type public.signup_match_status as enum ('matched', 'fuzzy', 'no_match');
create type public.signup_review_status as enum (
  'pending_review',     -- exception queue (fuzzy / no match)
  'auto_approved',      -- matched + enrolled automatically
  'approved',           -- approved by a reviewer + enrolled
  'rejected',           -- reviewer rejected; templated email sent
  'duplicate',          -- organization already enrolled
  'enrollment_closed'   -- final tier capped and full; queued for super admin
);

-- -----------------------------------------------------------------------------
-- Organizations: enrollment, tier, payment
-- -----------------------------------------------------------------------------
alter table public.organizations
  add column normalized_name      text,
  add column member_ref           text,
  add column primary_email_domain text,
  add column enrollment_seq       integer check (enrollment_seq >= 1),
  add column tier_id              uuid references public.pricing_tiers (id) on delete restrict,
  add column amount_due_cents     integer not null default 0 check (amount_due_cents >= 0),
  add column currency             text not null default 'USD',
  add column payment_status       public.payment_status not null default 'not_required',
  add column payment_method       public.payment_method,
  add column invoice_number       text,
  add column payment_notes        text,
  add column status               public.org_status not null default 'active',
  add column activated_at         timestamptz,
  add column signup_id            uuid,
  add column point_person_name    text,
  add column point_person_title   text,
  add column point_person_email   text;

-- backfill sequence for orgs that predate the funnel (seed data)
with numbered as (
  select id, row_number() over (partition by association_id order by created_at, id) as rn
  from public.organizations
)
update public.organizations o set enrollment_seq = n.rn, activated_at = coalesce(o.activated_at, o.created_at)
from numbered n where n.id = o.id and o.enrollment_seq is null;

create unique index organizations_seq_unique on public.organizations (association_id, enrollment_seq);
create unique index organizations_normalized_name_unique
  on public.organizations (association_id, normalized_name) where normalized_name is not null;
create index organizations_member_ref_idx on public.organizations (association_id, member_ref);
create index organizations_domain_idx on public.organizations (association_id, primary_email_domain);
create index organizations_payment_idx on public.organizations (payment_status)
  where payment_status in ('awaiting_approval', 'invoice_sent');

-- -----------------------------------------------------------------------------
-- Signups
-- -----------------------------------------------------------------------------
create table public.signups (
  id                        uuid primary key default gen_random_uuid(),
  created_at                timestamptz not null default now(),
  association_id            uuid not null references public.associations (id) on delete cascade,
  source                    text not null default 'self' check (source in ('self', 'admin')),
  org_name                  text not null,
  normalized_name           text not null,
  member_id_input           text,
  member_ref                text,            -- normalized member id
  email_domain              text,            -- org domain from point person / submitter email
  submitter_name            text not null,
  submitter_email           text not null,
  submitter_title           text,
  point_person_name         text not null,
  point_person_title        text,
  point_person_email        text not null,
  point_person_is_submitter boolean not null default false,
  match_status              public.signup_match_status not null,
  matched_member_id         uuid references public.association_members (id) on delete set null,
  match_score               real,
  match_reason              text,
  match_candidates          jsonb not null default '[]'::jsonb,
  review_status             public.signup_review_status not null default 'pending_review',
  reviewed_by               uuid references auth.users (id) on delete set null,
  reviewed_at               timestamptz,
  rejection_reason          text,
  review_notes              text,
  organization_id           uuid references public.organizations (id) on delete set null,
  duplicate_of_org_id       uuid references public.organizations (id) on delete set null,
  ip_hash                   text,
  user_agent                text
);
create index signups_queue_idx on public.signups (association_id, review_status, created_at desc);
create index signups_ip_idx on public.signups (ip_hash, created_at desc);

alter table public.organizations
  add constraint organizations_signup_fk foreign key (signup_id) references public.signups (id) on delete set null;

create trigger signups_audit after insert or update or delete on public.signups
  for each row execute function private.audit_row_change();

-- -----------------------------------------------------------------------------
-- Verification
-- -----------------------------------------------------------------------------
/**
 * Best member-list candidates for a sign-up, against the association's
 * CURRENT import only. match_status:
 *   matched — member id (with corroborating name/domain) or exact normalized name
 *   fuzzy   — similar name or same email domain: needs a human (never auto-approved)
 * Returns no rows when nothing plausible exists (= no_match).
 */
create or replace function public.match_signup_member(
  p_association_id uuid,
  p_normalized text,
  p_member_ref text,
  p_domain text
)
returns table (member_row_id uuid, org_name text, member_id text, score real, match_status text, reason text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_import uuid;
begin
  select i.id into v_import
  from public.association_member_imports i
  where i.association_id = p_association_id and i.status = 'completed';
  if v_import is null then
    return;
  end if;

  -- 1. member id, corroborated by a similar name or the same domain
  if coalesce(p_member_ref, '') <> '' then
    return query
      select m.id, m.org_name, m.member_id,
             extensions.similarity(m.normalized_name, p_normalized)::real,
             case when extensions.similarity(m.normalized_name, p_normalized) >= 0.3
                    or (p_domain is not null and m.email_domain = p_domain)
                  then 'matched' else 'fuzzy' end,
             case when extensions.similarity(m.normalized_name, p_normalized) >= 0.3
                    or (p_domain is not null and m.email_domain = p_domain)
                  then 'member_id' else 'member_id_name_mismatch' end
      from public.association_members m
      where m.import_id = v_import and lower(m.member_id) = lower(p_member_ref)
      limit 1;
    if found then return; end if;
  end if;

  -- 2. exact normalized name
  return query
    select m.id, m.org_name, m.member_id, 1.0::real, 'matched', 'exact_name'
    from public.association_members m
    where m.import_id = v_import and m.normalized_name = p_normalized
    limit 1;
  if found then return; end if;

  -- 3. fuzzy name and/or same email domain -> human review
  return query
    select x.id, x.org_name, x.member_id, x.s::real, 'fuzzy', x.why
    from (
      select m.id, m.org_name, m.member_id,
             greatest(
               extensions.similarity(m.normalized_name, p_normalized),
               case when p_domain is not null and m.email_domain = p_domain then 0.6 else 0 end
             ) as s,
             case when p_domain is not null and m.email_domain = p_domain then 'same_domain' else 'similar_name' end as why
      from public.association_members m
      where m.import_id = v_import
        and (extensions.similarity(m.normalized_name, p_normalized) >= 0.35
             or (p_domain is not null and m.email_domain = p_domain))
    ) x
    order by x.s desc
    limit 3;
end;
$$;

-- -----------------------------------------------------------------------------
-- Enrollment (race-safe)
-- -----------------------------------------------------------------------------
/**
 * Enroll the organization behind a sign-up. Serialized per association by a
 * row lock on the association, so concurrent sign-ups get distinct, gapless
 * sequence numbers and correct tiers. Server-only (service role).
 * Returns jsonb: {result: enrolled|duplicate|enrollment_closed|already_enrolled, ...}
 */
create or replace function public.enroll_signup(p_signup_id uuid, p_actor_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s          public.signups%rowtype;
  v_existing public.organizations%rowtype;
  v_tier     public.pricing_tiers%rowtype;
  v_found    boolean := false;
  v_cum      integer := 0;
  v_seq      integer;
  v_org_id   uuid;
  v_payment  public.payment_status;
  v_status   public.org_status;
begin
  if p_actor_id is not null then
    perform set_config('app.actor_id', p_actor_id::text, true);
  end if;

  select * into s from public.signups where id = p_signup_id for update;
  if not found then
    raise exception 'signup % not found', p_signup_id;
  end if;
  if s.organization_id is not null then
    return jsonb_build_object('result', 'already_enrolled', 'organization_id', s.organization_id);
  end if;
  if s.review_status = 'rejected' then
    raise exception 'signup was rejected';
  end if;

  -- serialize all enrollments for this association
  perform 1 from public.associations where id = s.association_id for update;

  -- duplicate: same normalized name, member id, or org email domain
  select * into v_existing
  from public.organizations o
  where o.association_id = s.association_id
    and (o.normalized_name = s.normalized_name
         or (s.member_ref is not null and o.member_ref = s.member_ref)
         or (s.email_domain is not null and o.primary_email_domain = s.email_domain))
  order by o.enrollment_seq
  limit 1;
  if found then
    update public.signups
    set review_status = 'duplicate', duplicate_of_org_id = v_existing.id,
        reviewed_by = coalesce(p_actor_id, reviewed_by), reviewed_at = now()
    where id = s.id;
    return jsonb_build_object('result', 'duplicate', 'organization_id', v_existing.id,
                              'point_person_name', v_existing.point_person_name,
                              'point_person_email', v_existing.point_person_email);
  end if;

  select coalesce(max(enrollment_seq), 0) + 1 into v_seq
  from public.organizations where association_id = s.association_id;

  for v_tier in
    select * from public.pricing_tiers where association_id = s.association_id order by sort_order
  loop
    if v_tier.max_orgs is null or v_seq <= v_cum + v_tier.max_orgs then
      v_found := true;
      exit;
    end if;
    v_cum := v_cum + v_tier.max_orgs;
  end loop;

  if not v_found then
    update public.signups set review_status = 'enrollment_closed' where id = s.id;
    return jsonb_build_object('result', 'enrollment_closed', 'enrollment_seq', v_seq);
  end if;

  if v_tier.price_cents = 0 then
    v_payment := 'not_required';
    v_status  := 'active';
  else
    v_payment := 'awaiting_approval';
    v_status  := 'awaiting_payment';
  end if;

  insert into public.organizations (
    association_id, name, normalized_name, member_ref, primary_email_domain,
    enrollment_seq, tier_id, amount_due_cents, currency, payment_status, status,
    activated_at, signup_id, point_person_name, point_person_title, point_person_email
  ) values (
    s.association_id, s.org_name, s.normalized_name, s.member_ref, s.email_domain,
    v_seq, v_tier.id, v_tier.price_cents, v_tier.currency, v_payment, v_status,
    case when v_status = 'active' then now() end, s.id,
    s.point_person_name, s.point_person_title, s.point_person_email
  )
  returning id into v_org_id;

  update public.signups
  set organization_id = v_org_id,
      review_status = case when p_actor_id is null then 'auto_approved' else 'approved' end::public.signup_review_status,
      reviewed_by = p_actor_id,
      reviewed_at = case when p_actor_id is not null then now() end
  where id = s.id;

  return jsonb_build_object(
    'result', 'enrolled', 'organization_id', v_org_id, 'enrollment_seq', v_seq,
    'tier_label', v_tier.label, 'price_cents', v_tier.price_cents, 'currency', v_tier.currency,
    'payment_status', v_payment, 'status', v_status
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- Payments (manual for now; Stripe webhook will call the same transition)
-- -----------------------------------------------------------------------------
create or replace function private.apply_payment_status(
  p_org_id uuid,
  p_status public.payment_status,
  p_method public.payment_method,
  p_invoice text,
  p_notes text,
  p_amount_due_cents integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old public.organizations%rowtype;
  v_new public.organizations%rowtype;
begin
  select * into v_old from public.organizations where id = p_org_id for update;
  if not found then
    raise exception 'organization % not found', p_org_id;
  end if;

  update public.organizations set
    payment_status   = p_status,
    payment_method   = p_method,
    invoice_number   = nullif(trim(p_invoice), ''),
    payment_notes    = nullif(trim(p_notes), ''),
    amount_due_cents = coalesce(p_amount_due_cents, amount_due_cents),
    status = case
      when status = 'awaiting_payment' and p_status in ('paid', 'waived', 'not_required') then 'active'::public.org_status
      else status end,
    activated_at = case
      when status = 'awaiting_payment' and p_status in ('paid', 'waived', 'not_required') then now()
      else activated_at end
  where id = p_org_id
  returning * into v_new;

  return jsonb_build_object(
    'activated', v_old.status = 'awaiting_payment' and v_new.status = 'active',
    'status', v_new.status, 'payment_status', v_new.payment_status
  );
end;
$$;

/** Super-admin UI entry point (checks role; audit records auth.uid()). */
create or replace function public.set_payment_status(
  p_org_id uuid,
  p_status public.payment_status,
  p_method public.payment_method default null,
  p_invoice text default null,
  p_notes text default null,
  p_amount_due_cents integer default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not private.is_super_admin() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  return private.apply_payment_status(p_org_id, p_status, p_method, p_invoice, p_notes, p_amount_due_cents);
end;
$$;

grant execute on function private.apply_payment_status(uuid, public.payment_status, public.payment_method, text, text, integer)
  to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Grants
-- -----------------------------------------------------------------------------
revoke all on function public.match_signup_member(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.match_signup_member(uuid, text, text, text) to service_role;
revoke all on function public.enroll_signup(uuid, uuid) from public, anon, authenticated;
grant execute on function public.enroll_signup(uuid, uuid) to service_role;
revoke all on function public.set_payment_status(uuid, public.payment_status, public.payment_method, text, text, integer) from public, anon;
grant execute on function public.set_payment_status(uuid, public.payment_status, public.payment_method, text, text, integer) to authenticated;

grant select on public.signups to authenticated;
grant select, insert, update, delete on public.signups to service_role;

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.signups enable row level security;

-- Reviewers: super admins (all) and association admins (their association).
-- All writes go through authorized server actions using the service role.
create policy "signups: reviewers read" on public.signups
  for select to authenticated
  using ((select private.is_super_admin()) or private.is_association_admin(association_id));
