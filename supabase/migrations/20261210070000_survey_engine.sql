-- Phase 5: survey engine — invitations, responses (kept apart from identity),
-- reminders, progress with minimum group size.

alter table public.assessments
  add column launched_at          timestamptz,
  add column closed_at            timestamptz,
  -- PROVISIONAL(§12.9): reminders on day 3 and day 7 after launch, and 2 days before close.
  add column reminder_days        integer[] not null default '{3,7}',
  add column reminder_days_before_close integer not null default 2,
  add column instrument_version   text;

create type public.invitation_status as enum
  ('pending', 'sent', 'opened', 'started', 'completed', 'bounced', 'opted_out');

-- -----------------------------------------------------------------------------
-- survey_invitations: one per participant per assessment.
-- The raw token is only readable by the service role (column privileges), so
-- no portal user can ever obtain someone else's survey link.
-- -----------------------------------------------------------------------------
create table public.survey_invitations (
  id               uuid primary key default gen_random_uuid(),
  assessment_id    uuid not null references public.assessments (id) on delete cascade,
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  person_id        uuid references public.people (id) on delete set null,
  token            text not null unique check (length(token) >= 32),
  status           public.invitation_status not null default 'pending',
  sent_at          timestamptz,
  opened_at        timestamptz,
  started_at       timestamptz,
  completed_at     timestamptz,
  last_reminded_at timestamptz,
  reminder_count   integer not null default 0,
  expires_at       timestamptz not null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (assessment_id, person_id)
);
create index survey_invitations_assessment_idx on public.survey_invitations (assessment_id, status);

create trigger survey_invitations_updated_at before update on public.survey_invitations
  for each row execute function private.set_updated_at();

alter table public.survey_invitations enable row level security;
create policy "survey_invitations: super admins read" on public.survey_invitations
  for select to authenticated using ((select private.is_super_admin()));

revoke all on public.survey_invitations from authenticated, anon;
grant select (id, assessment_id, organization_id, person_id, status, sent_at, opened_at, started_at,
              completed_at, last_reminded_at, reminder_count, expires_at, created_at, updated_at)
  on public.survey_invitations to authenticated;
grant select, insert, update, delete on public.survey_invitations to service_role;

-- -----------------------------------------------------------------------------
-- survey_responses: answers, keyed by an HMAC of the token (respondent_key) —
-- no person_id, no invitation id. PROVISIONAL(§12.4) confidential model:
-- reporting reads only this table and never joins back to identity. Tags
-- (role level, location, corporate/field) are copied at submission so
-- breakdowns work; every breakdown respects the minimum group size (§8).
-- -----------------------------------------------------------------------------
create table public.survey_responses (
  id                 uuid primary key default gen_random_uuid(),
  assessment_id      uuid not null references public.assessments (id) on delete cascade,
  organization_id    uuid not null references public.organizations (id) on delete cascade,
  respondent_key     text not null,
  instrument_version text not null,
  answers            jsonb not null default '{}'::jsonb,
  role_level         public.role_level,
  is_field           boolean,
  location           text,
  started_at         timestamptz not null default now(),
  completed_at       timestamptz,
  updated_at         timestamptz not null default now(),
  unique (assessment_id, respondent_key)
);
create trigger survey_responses_updated_at before update on public.survey_responses
  for each row execute function private.set_updated_at();

alter table public.survey_responses enable row level security;
-- No policies: only the service role (server-side survey + methodology code) touches answers.
revoke all on public.survey_responses from authenticated, anon;
grant select, insert, update, delete on public.survey_responses to service_role;

-- -----------------------------------------------------------------------------
-- Progress for the portal and the console, with small groups suppressed.
-- Returns one row per (dimension, group): dimension in overall | location |
-- role_level | workplace. Groups with fewer than k invited people are merged
-- into "Other groups" (and dropped if that is still below k).
-- -----------------------------------------------------------------------------
create or replace function public.assessment_progress(p_assessment_id uuid)
returns table (dimension text, group_key text, invited integer, started integer, completed integer, suppressed boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_k   integer;
begin
  select a.organization_id,
         greatest(coalesce((s.settings ->> 'minRespondentGroupSize')::integer, 5), 1)
    into v_org, v_k
  from public.assessments a
  join public.organizations o on o.id = a.organization_id
  join public.associations s on s.id = o.association_id
  where a.id = p_assessment_id;

  if v_org is null then
    return;
  end if;
  if not (private.is_super_admin() or private.has_org_role(v_org)) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  return query
  with base as (
    select i.status, p.location, p.role_level::text as role_level, p.is_field
    from public.survey_invitations i
    left join public.people p on p.id = i.person_id
    where i.assessment_id = p_assessment_id and i.status <> 'opted_out'
  ),
  grouped as (
    select 'overall'::text as dim, 'All participants'::text as key, b.* from base b
    union all select 'location', coalesce(nullif(btrim(b.location), ''), 'Unspecified'), b.* from base b
    union all select 'role_level', coalesce(b.role_level, 'unknown'), b.* from base b
    union all select 'workplace', case when b.is_field then 'field' else 'corporate' end, b.* from base b
  ),
  counts as (
    select g.dim, g.key,
           count(*)::integer as n,
           count(*) filter (where g.status in ('started', 'completed'))::integer as s,
           count(*) filter (where g.status = 'completed')::integer as c
    from grouped g group by g.dim, g.key
  ),
  merged as (
    select c.dim, case when c.n >= v_k or c.dim = 'overall' then c.key else 'Other groups' end as key,
           sum(c.n)::integer as n, sum(c.s)::integer as s, sum(c.c)::integer as c,
           bool_or(c.n < v_k and c.dim <> 'overall') as merged_small
    from counts c group by 1, 2
  )
  select m.dim, m.key,
         case when m.n >= v_k or m.dim = 'overall' then m.n end,
         case when m.n >= v_k or m.dim = 'overall' then m.s end,
         case when m.n >= v_k or m.dim = 'overall' then m.c end,
         m.merged_small or m.n < v_k
  from merged m
  order by m.dim, m.n desc nulls last, m.key;
end;
$$;

revoke all on function public.assessment_progress(uuid) from public, anon;
grant execute on function public.assessment_progress(uuid) to authenticated, service_role;
