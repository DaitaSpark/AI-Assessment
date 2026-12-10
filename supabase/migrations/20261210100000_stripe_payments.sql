-- Phase 8: Stripe payments. Stripe sets the same payment_status the Super Admin
-- sets manually (§6) through private.apply_payment_status; nothing else changes.

alter table public.organizations
  add column stripe_customer_id         text,
  add column stripe_invoice_id          text,
  add column stripe_checkout_session_id text;

-- Webhook event log: idempotency (each Stripe event processed once) + audit trail.
create table public.payment_events (
  id               uuid primary key default gen_random_uuid(),
  provider         text not null default 'stripe',
  event_id         text not null,
  event_type       text not null,
  organization_id  uuid references public.organizations (id) on delete set null,
  amount_cents     integer,
  currency         text,
  payload          jsonb not null,
  result           text,
  received_at      timestamptz not null default now(),
  unique (provider, event_id)
);
create index payment_events_org_idx on public.payment_events (organization_id, received_at desc);

alter table public.payment_events enable row level security;
create policy "payment_events: super admins read" on public.payment_events
  for select to authenticated using ((select private.is_super_admin()));
grant select on public.payment_events to authenticated;
grant select, insert, update on public.payment_events to service_role;

-- Service-role entry point for payment providers. Keeps the existing invoice
-- number and notes unless new values are given, and appends a provider note.
create or replace function public.apply_provider_payment(
  p_org_id uuid,
  p_status public.payment_status,
  p_method public.payment_method,
  p_invoice_number text default null,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org public.organizations;
begin
  select * into v_org from public.organizations where id = p_org_id;
  if v_org.id is null then
    raise exception 'organization not found' using errcode = 'P0002';
  end if;
  -- never downgrade a settled organization (e.g. a late "invoice sent" event after "paid")
  if v_org.payment_status in ('paid', 'waived', 'not_required') and p_status not in ('paid', 'waived', 'not_required') then
    return jsonb_build_object('activated', false, 'status', v_org.status, 'payment_status', v_org.payment_status, 'ignored', true);
  end if;
  return private.apply_payment_status(
    p_org_id,
    p_status,
    coalesce(p_method, v_org.payment_method),
    coalesce(nullif(btrim(p_invoice_number), ''), v_org.invoice_number, ''),
    btrim(concat_ws(E'\n', nullif(v_org.payment_notes, ''), nullif(btrim(p_note), ''))),
    null
  );
end;
$$;

revoke all on function public.apply_provider_payment(uuid, public.payment_status, public.payment_method, text, text) from public, anon, authenticated;
grant execute on function public.apply_provider_payment(uuid, public.payment_status, public.payment_method, text, text) to service_role;
