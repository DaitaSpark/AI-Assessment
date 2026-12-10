-- Phase 6: reports. PROVISIONAL(§12.5): the system generates a draft when the
-- survey closes; our team reviews/edits it; PROVISIONAL(§12.6): a Super Admin
-- releases it, and release is blocked while payment is outstanding.

create type public.report_status as enum ('draft', 'released', 'withdrawn');

create table public.reports (
  id                  uuid primary key default gen_random_uuid(),
  assessment_id       uuid not null unique references public.assessments (id) on delete cascade,
  organization_id     uuid not null references public.organizations (id) on delete cascade,
  status              public.report_status not null default 'draft',
  methodology_version text not null,
  content             jsonb not null,
  -- consultant-authored parts (edited before release)
  executive_summary   text not null default '',
  recommendations     text not null default '',
  show_comments       boolean not null default false,
  generated_at        timestamptz not null default now(),
  released_at         timestamptz,
  released_by         uuid references auth.users (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index reports_org_idx on public.reports (organization_id);

create trigger reports_updated_at before update on public.reports
  for each row execute function private.set_updated_at();
create trigger reports_audit after insert or update or delete on public.reports
  for each row execute function private.audit_row_change();

alter table public.reports enable row level security;

-- Super admins see everything; the organization's admins and report viewers
-- see a report only once it is released. Association admins never do (§2, §8).
create policy "reports: super admins read" on public.reports
  for select to authenticated using ((select private.is_super_admin()));
create policy "reports: org members read released" on public.reports
  for select to authenticated
  using (status = 'released' and (select private.has_org_role(organization_id, array['org_admin', 'report_viewer']::public.app_role[])));
create policy "reports: super admins update" on public.reports
  for update to authenticated
  using ((select private.is_super_admin())) with check ((select private.is_super_admin()));

grant select on public.reports to authenticated;
grant update (executive_summary, recommendations, show_comments) on public.reports to authenticated;
grant select, insert, update, delete on public.reports to service_role;

-- Release / withdraw: Super Admin only; release requires a closed survey and no
-- outstanding payment.
create or replace function public.set_report_release(p_report_id uuid, p_release boolean)
returns public.reports
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_r   public.reports;
  v_org public.organizations;
  v_a   public.assessments;
begin
  if not private.is_super_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select * into v_r from public.reports where id = p_report_id for update;
  if v_r.id is null then
    raise exception 'report not found' using errcode = 'P0002';
  end if;

  if p_release then
    select * into v_org from public.organizations where id = v_r.organization_id;
    select * into v_a from public.assessments where id = v_r.assessment_id;
    if v_a.status <> 'closed' then
      raise exception 'the survey has not closed yet' using errcode = 'P0001';
    end if;
    if v_org.payment_status not in ('paid', 'waived', 'not_required') then
      raise exception 'payment is outstanding — mark it paid or waived first' using errcode = 'P0001';
    end if;
    update public.reports set status = 'released', released_at = now(), released_by = auth.uid()
     where id = p_report_id returning * into v_r;
  else
    update public.reports set status = 'withdrawn' where id = p_report_id returning * into v_r;
  end if;
  return v_r;
end;
$$;

revoke all on function public.set_report_release(uuid, boolean) from public, anon;
grant execute on function public.set_report_release(uuid, boolean) to authenticated, service_role;
