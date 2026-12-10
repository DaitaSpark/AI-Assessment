-- Phase 7: association-level aggregate results (§8). A snapshot per association,
-- computed server-side (methodology module) from organizations whose reports
-- are released. Association admins can read it only when it covers at least
-- `min_org_group_size` organizations. Individual organizations' results are
-- never exposed to association admins.

create table public.association_aggregates (
  id                  uuid primary key default gen_random_uuid(),
  association_id      uuid not null unique references public.associations (id) on delete cascade,
  org_count           integer not null check (org_count >= 0),
  respondent_count    integer not null check (respondent_count >= 0),
  min_org_group_size  integer not null check (min_org_group_size >= 1),
  methodology_version text not null,
  content             jsonb not null,
  computed_at         timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create trigger association_aggregates_updated_at before update on public.association_aggregates
  for each row execute function private.set_updated_at();

alter table public.association_aggregates enable row level security;

create policy "association_aggregates: super admins read" on public.association_aggregates
  for select to authenticated using ((select private.is_super_admin()));
create policy "association_aggregates: association admins read when large enough" on public.association_aggregates
  for select to authenticated
  using (org_count >= min_org_group_size and (select private.is_association_admin(association_id)));

grant select on public.association_aggregates to authenticated;
grant select, insert, update, delete on public.association_aggregates to service_role;

-- Enrollment and progress counts for the association portal (counts only).
create or replace function public.association_stats(p_association_id uuid)
returns table (
  enrolled integer,
  active integer,
  awaiting_payment integer,
  surveys_scheduled integer,
  surveys_live integer,
  surveys_closed integer,
  reports_released integer,
  min_org_group_size integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (private.is_super_admin() or private.is_association_admin(p_association_id)) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query
  select
    (select count(*)::integer from public.organizations o where o.association_id = p_association_id),
    (select count(*)::integer from public.organizations o where o.association_id = p_association_id and o.status = 'active'),
    (select count(*)::integer from public.organizations o where o.association_id = p_association_id and o.status = 'awaiting_payment'),
    (select count(distinct a.organization_id)::integer from public.assessments a join public.organizations o on o.id = a.organization_id
      where o.association_id = p_association_id and a.status = 'scheduled'),
    (select count(distinct a.organization_id)::integer from public.assessments a join public.organizations o on o.id = a.organization_id
      where o.association_id = p_association_id and a.status = 'live'),
    (select count(distinct a.organization_id)::integer from public.assessments a join public.organizations o on o.id = a.organization_id
      where o.association_id = p_association_id and a.status = 'closed'),
    (select count(distinct r.organization_id)::integer from public.reports r join public.organizations o on o.id = r.organization_id
      where o.association_id = p_association_id and r.status = 'released'),
    (select greatest(coalesce((s.settings ->> 'minOrgGroupSize')::integer, 5), 1) from public.associations s where s.id = p_association_id);
end;
$$;

revoke all on function public.association_stats(uuid) from public, anon;
grant execute on function public.association_stats(uuid) to authenticated, service_role;
