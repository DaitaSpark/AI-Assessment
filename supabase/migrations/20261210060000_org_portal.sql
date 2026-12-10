-- Phase 4: organization portal — roster (people), assessments (survey window
-- proposal + launch approval).

create type public.role_level as enum ('executive', 'senior_leader', 'manager', 'frontline');
create type public.person_status as enum
  ('not_invited', 'invited', 'opened', 'started', 'completed', 'bounced', 'opted_out');
create type public.assessment_approval as enum ('draft', 'pending_review', 'approved', 'changes_requested');
create type public.assessment_status as enum ('planning', 'scheduled', 'live', 'closed', 'cancelled');

-- -----------------------------------------------------------------------------
-- people (the roster)
-- -----------------------------------------------------------------------------
create table public.people (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  full_name        text not null check (length(btrim(full_name)) between 1 and 160),
  title            text not null check (length(btrim(title)) between 1 and 160),
  email            text not null check (email = lower(btrim(email)) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role_level       public.role_level not null,
  location         text not null default '' check (length(location) <= 160),
  is_field         boolean not null,
  can_view_report  boolean not null default false,
  -- §12.7: a report viewer (e.g. a board member) need not take the survey
  is_participant   boolean not null default true,
  status           public.person_status not null default 'not_invited',
  user_id          uuid references auth.users (id) on delete set null,
  created_by       uuid references auth.users (id) on delete set null default auth.uid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (organization_id, email)
);
create index people_org_idx on public.people (organization_id);
create index people_user_idx on public.people (user_id) where user_id is not null;

create trigger people_updated_at before update on public.people
  for each row execute function private.set_updated_at();
create trigger people_audit after insert or update or delete on public.people
  for each row execute function private.audit_row_change();

-- Signed-in non-super-admin users (point people) cannot set system-managed
-- columns: survey status and the linked auth user.
create or replace function private.guard_people_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and not private.is_super_admin() then
    if tg_op = 'INSERT' then
      new.status := 'not_invited';
      new.user_id := null;
    else
      new.status := old.status;
      new.user_id := old.user_id;
      new.organization_id := old.organization_id;
    end if;
  end if;
  return new;
end;
$$;
create trigger people_guard before insert or update on public.people
  for each row execute function private.guard_people_write();

alter table public.people enable row level security;

create policy "people: org admins and super admins read" on public.people
  for select to authenticated
  using ((select private.is_super_admin()) or (select private.has_org_role(organization_id, array['org_admin']::public.app_role[])));
create policy "people: org admins and super admins insert" on public.people
  for insert to authenticated
  with check ((select private.is_super_admin()) or (select private.has_org_role(organization_id, array['org_admin']::public.app_role[])));
create policy "people: org admins and super admins update" on public.people
  for update to authenticated
  using ((select private.is_super_admin()) or (select private.has_org_role(organization_id, array['org_admin']::public.app_role[])))
  with check ((select private.is_super_admin()) or (select private.has_org_role(organization_id, array['org_admin']::public.app_role[])));
create policy "people: org admins and super admins delete" on public.people
  for delete to authenticated
  using ((select private.is_super_admin()) or (select private.has_org_role(organization_id, array['org_admin']::public.app_role[])));

grant select, insert, update, delete on public.people to authenticated;
grant select, insert, update, delete on public.people to service_role;

-- -----------------------------------------------------------------------------
-- assessments
-- -----------------------------------------------------------------------------
create table public.assessments (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  proposed_start   timestamptz,
  proposed_end     timestamptz,
  approval_status  public.assessment_approval not null default 'draft',
  status           public.assessment_status not null default 'planning',
  submitted_at     timestamptz,
  submitted_by     uuid references auth.users (id) on delete set null,
  reviewed_at      timestamptz,
  reviewed_by      uuid references auth.users (id) on delete set null,
  review_notes     text,
  -- result of the (currently disabled) auto-approval rules engine (§12.10)
  rule_check       jsonb,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (proposed_end is null or proposed_start is null or proposed_end > proposed_start)
);
create unique index assessments_one_open_per_org on public.assessments (organization_id)
  where status not in ('closed', 'cancelled');

create trigger assessments_updated_at before update on public.assessments
  for each row execute function private.set_updated_at();
create trigger assessments_audit after insert or update or delete on public.assessments
  for each row execute function private.audit_row_change();

alter table public.assessments enable row level security;

create policy "assessments: org members and super admins read" on public.assessments
  for select to authenticated
  using ((select private.is_super_admin()) or (select private.has_org_role(organization_id)));
-- No insert/update/delete policies for authenticated: writes go through the
-- functions below (or the service role), so approval can't be self-granted.

grant select on public.assessments to authenticated;
grant select, insert, update, delete on public.assessments to service_role;

-- Point person proposes (or re-proposes) the survey window. Goes to review.
create or replace function public.propose_assessment_window(
  p_organization_id uuid,
  p_start timestamptz,
  p_end timestamptz
)
returns public.assessments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org public.organizations;
  v_a   public.assessments;
begin
  if not (private.is_super_admin()
          or private.has_org_role(p_organization_id, array['org_admin']::public.app_role[])) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select * into v_org from public.organizations where id = p_organization_id;
  if v_org.id is null or v_org.status <> 'active' then
    raise exception 'organization is not active' using errcode = 'P0001';
  end if;
  if p_start is null or p_end is null or p_end <= p_start then
    raise exception 'the survey must end after it starts' using errcode = '22023';
  end if;
  if p_start < now() then
    raise exception 'the start date must be in the future' using errcode = '22023';
  end if;
  if p_end - p_start > interval '90 days' then
    raise exception 'the survey window can be at most 90 days' using errcode = '22023';
  end if;

  select * into v_a from public.assessments
  where organization_id = p_organization_id and status not in ('closed', 'cancelled')
  for update;

  if v_a.id is null then
    insert into public.assessments
      (organization_id, proposed_start, proposed_end, approval_status, submitted_at, submitted_by)
    values (p_organization_id, p_start, p_end, 'pending_review', now(), auth.uid())
    returning * into v_a;
  elsif v_a.status <> 'planning' and not (v_a.status = 'scheduled' and v_a.proposed_start > now()) then
    raise exception 'the survey has already started' using errcode = 'P0001';
  else
    update public.assessments
       set proposed_start = p_start,
           proposed_end = p_end,
           approval_status = 'pending_review',
           status = 'planning',
           submitted_at = now(),
           submitted_by = auth.uid(),
           reviewed_at = null,
           reviewed_by = null,
           rule_check = null
     where id = v_a.id
    returning * into v_a;
  end if;
  return v_a;
end;
$$;

-- Super Admin approves or requests changes.
create or replace function public.review_assessment(
  p_assessment_id uuid,
  p_decision text,
  p_notes text default null
)
returns public.assessments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a public.assessments;
begin
  if not private.is_super_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select * into v_a from public.assessments where id = p_assessment_id for update;
  if v_a.id is null then
    raise exception 'assessment not found' using errcode = 'P0002';
  end if;
  if v_a.approval_status <> 'pending_review' then
    raise exception 'this survey window is not awaiting review' using errcode = 'P0001';
  end if;

  if p_decision = 'approve' then
    update public.assessments
       set approval_status = 'approved', status = 'scheduled',
           reviewed_at = now(), reviewed_by = auth.uid(), review_notes = nullif(btrim(p_notes), '')
     where id = v_a.id returning * into v_a;
  elsif p_decision = 'request_changes' then
    if coalesce(btrim(p_notes), '') = '' then
      raise exception 'explain what needs to change' using errcode = '22023';
    end if;
    update public.assessments
       set approval_status = 'changes_requested', status = 'planning',
           reviewed_at = now(), reviewed_by = auth.uid(), review_notes = btrim(p_notes)
     where id = v_a.id returning * into v_a;
  else
    raise exception 'unknown decision' using errcode = '22023';
  end if;
  return v_a;
end;
$$;

revoke all on function public.propose_assessment_window(uuid, timestamptz, timestamptz) from public, anon;
revoke all on function public.review_assessment(uuid, text, text) from public, anon;
grant execute on function public.propose_assessment_window(uuid, timestamptz, timestamptz) to authenticated, service_role;
grant execute on function public.review_assessment(uuid, text, text) to authenticated, service_role;
grant execute on function private.guard_people_write() to authenticated, service_role;
