-- While a survey is live the roster is frozen for point people (invitations are
-- tied to it). Only "can view report" may still change. Super admins and the
-- service role are not restricted.
create or replace function private.guard_roster_frozen()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid := coalesce(new.organization_id, old.organization_id);
begin
  if (select auth.uid()) is null or private.is_super_admin() then
    return coalesce(new, old);
  end if;
  if exists (select 1 from public.assessments a where a.organization_id = v_org and a.status = 'live') then
    if tg_op = 'UPDATE'
       and (to_jsonb(new) - 'can_view_report' - 'updated_at') = (to_jsonb(old) - 'can_view_report' - 'updated_at') then
      return new;
    end if;
    raise exception 'the roster can''t be changed while the survey is open' using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger people_roster_frozen
  before insert or update or delete on public.people
  for each row execute function private.guard_roster_frozen();

grant execute on function private.guard_roster_frozen() to authenticated, service_role;
