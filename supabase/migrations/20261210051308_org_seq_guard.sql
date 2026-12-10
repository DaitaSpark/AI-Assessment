-- Every organization gets an enrollment sequence number, however it is
-- inserted (enroll_signup assigns it explicitly; anything else gets the next
-- number under the same per-association lock). Tier pricing depends on it.

create or replace function private.assign_enrollment_seq()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.enrollment_seq is null then
    perform 1 from public.associations where id = new.association_id for update;
    select coalesce(max(enrollment_seq), 0) + 1 into new.enrollment_seq
    from public.organizations where association_id = new.association_id;
  end if;
  return new;
end;
$$;

create trigger organizations_assign_seq
  before insert on public.organizations
  for each row execute function private.assign_enrollment_seq();

update public.organizations o set enrollment_seq = sub.next
from (
  select o2.id,
         coalesce((select max(enrollment_seq) from public.organizations x where x.association_id = o2.association_id), 0)
           + row_number() over (partition by o2.association_id order by o2.created_at, o2.id) as next
  from public.organizations o2
  where o2.enrollment_seq is null
) sub
where sub.id = o.id;

alter table public.organizations alter column enrollment_seq set not null;
