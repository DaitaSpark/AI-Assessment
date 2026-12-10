-- This project does NOT auto-grant table privileges to the Data API roles.
-- Every table must grant exactly what it needs (RLS still filters rows).
-- Rule for all future migrations: explicit GRANTs per table, never to anon
-- unless the table is intentionally public.

-- Remove privileges no API role needs
revoke truncate, trigger, references on
  public.profiles, public.associations, public.organizations,
  public.memberships, public.audit_log
from authenticated, service_role;

-- profiles: users read (RLS) and may edit only full_name (granted earlier)
grant select on public.profiles to authenticated;
grant select, insert, update, delete on public.profiles to service_role;

-- associations / organizations / memberships: RLS restricts writes to super admins
grant select, insert, update, delete on public.associations  to authenticated, service_role;
grant select, insert, update, delete on public.organizations to authenticated, service_role;
grant select, insert, update, delete on public.memberships   to authenticated, service_role;

-- audit_log: append-only. Super admins read (RLS); server code may append.
grant select on public.audit_log to authenticated;
grant select, insert on public.audit_log to service_role;
