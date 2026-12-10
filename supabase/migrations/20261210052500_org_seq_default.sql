-- Let callers omit enrollment_seq: the column defaults to 0, which the trigger
-- treats like NULL and replaces with the next number for the association.
create or replace function private.assign_enrollment_seq()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.enrollment_seq is null or new.enrollment_seq = 0 then
    perform 1 from public.associations where id = new.association_id for update;
    select coalesce(max(enrollment_seq), 0) + 1 into new.enrollment_seq
    from public.organizations where association_id = new.association_id;
  end if;
  return new;
end;
$$;

alter table public.organizations alter column enrollment_seq set default 0;
