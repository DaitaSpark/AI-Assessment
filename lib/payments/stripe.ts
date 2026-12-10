import "server-only";
import Stripe from "stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import { onboardOrganization } from "@/lib/signups/service";
import { logAudit } from "@/lib/audit";
import { env, optionalServerEnv } from "@/lib/env";
import type { Json } from "@/lib/supabase/database.types";

/**
 * Stripe integration (§6). Optional: with no STRIPE_SECRET_KEY the app keeps
 * working with manual payment status only. Stripe never changes anything but
 * the organization's payment fields — through the same DB transition the
 * Super Admin uses (apply_payment_status), so the rest of the app is unaware.
 */
export function stripeConfigured(): boolean {
  return !!optionalServerEnv("STRIPE_SECRET_KEY");
}

let client: Stripe | null = null;
function stripe(): Stripe {
  const key = optionalServerEnv("STRIPE_SECRET_KEY");
  if (!key) throw new Error("Stripe isn't configured (STRIPE_SECRET_KEY is not set).");
  if (!client) client = new Stripe(key, { appInfo: { name: "DAIta Spark AI Assessment" } });
  return client;
}

async function loadOrg(orgId: string) {
  const db = createAdminClient();
  const { data, error } = await db
    .from("organizations")
    .select("id, name, association_id, amount_due_cents, currency, payment_status, point_person_name, point_person_email, stripe_customer_id, associations(name)")
    .eq("id", orgId)
    .single();
  if (error) throw new Error(error.message);
  if (["paid", "waived", "not_required"].includes(data.payment_status)) throw new Error("This organization has nothing to pay.");
  if (!data.amount_due_cents || data.amount_due_cents <= 0) throw new Error("Set an amount due first.");
  if (!data.point_person_email) throw new Error("The organization has no billing contact email.");
  return data;
}

async function ensureCustomer(org: Awaited<ReturnType<typeof loadOrg>>): Promise<string> {
  if (org.stripe_customer_id) return org.stripe_customer_id;
  const customer = await stripe().customers.create({
    name: org.name,
    email: org.point_person_email!,
    metadata: { organization_id: org.id, association_id: org.association_id },
  });
  await createAdminClient().from("organizations").update({ stripe_customer_id: customer.id }).eq("id", org.id);
  return customer.id;
}

const description = (org: Awaited<ReturnType<typeof loadOrg>>) =>
  `AI Leadership Assessment — ${org.name}${org.associations?.name ? ` (${org.associations.name})` : ""}`;

/** Create, finalize and email a Stripe invoice (payable online by card or bank). */
export async function sendStripeInvoice(orgId: string, actorId: string) {
  const org = await loadOrg(orgId);
  const s = stripe();
  const customer = await ensureCustomer(org);
  const draft = await s.invoices.create({
    customer,
    collection_method: "send_invoice",
    days_until_due: 30,
    pending_invoice_items_behavior: "exclude",
    metadata: { organization_id: org.id },
    description: description(org),
  });
  await s.invoiceItems.create({ customer, invoice: draft.id!, amount: org.amount_due_cents, currency: org.currency.toLowerCase(), description: description(org) });
  const finalized = await s.invoices.finalizeInvoice(draft.id!);
  await s.invoices.sendInvoice(finalized.id!);

  await createAdminClient().from("organizations").update({ stripe_invoice_id: finalized.id }).eq("id", org.id);
  await createAdminClient().rpc("apply_provider_payment", {
    p_org_id: org.id,
    p_status: "invoice_sent",
    p_method: "invoice",
    p_invoice_number: finalized.number ?? "",
    p_note: `Stripe invoice ${finalized.number ?? finalized.id} sent to ${org.point_person_email}.`,
  });
  await logAudit({ actorUserId: actorId, action: "payment.stripe_invoice_sent", entity: "organizations", entityId: org.id, organizationId: org.id, associationId: org.association_id, after: { invoice: finalized.number, url: finalized.hosted_invoice_url } });
  return { number: finalized.number, url: finalized.hosted_invoice_url };
}

/** Create a card-payment link (Stripe Checkout, valid 24 hours) to send to the payer. */
export async function createCheckoutLink(orgId: string, actorId: string) {
  const org = await loadOrg(orgId);
  const customer = await ensureCustomer(org);
  const session = await stripe().checkout.sessions.create({
    mode: "payment",
    customer,
    client_reference_id: org.id,
    metadata: { organization_id: org.id },
    payment_intent_data: { metadata: { organization_id: org.id }, description: description(org) },
    line_items: [{ quantity: 1, price_data: { currency: org.currency.toLowerCase(), unit_amount: org.amount_due_cents, product_data: { name: description(org) } } }],
    success_url: `${env.siteUrl}/pay/thanks`,
    cancel_url: `${env.siteUrl}/pay/cancelled`,
  });
  await createAdminClient().from("organizations").update({ stripe_checkout_session_id: session.id, payment_method: "card" }).eq("id", org.id);
  await logAudit({ actorUserId: actorId, action: "payment.stripe_checkout_created", entity: "organizations", entityId: org.id, organizationId: org.id, associationId: org.association_id, after: { session: session.id } });
  return { url: session.url, expiresAt: new Date(session.expires_at * 1000).toISOString() };
}

// ---------------------------------------------------------------------------
// Webhooks
// ---------------------------------------------------------------------------
export function verifyStripeEvent(rawBody: string, signature: string | null): Stripe.Event {
  const secret = optionalServerEnv("STRIPE_WEBHOOK_SECRET");
  if (!secret) throw new WebhookError(503, "Stripe webhooks aren't configured.");
  if (!signature) throw new WebhookError(400, "Missing Stripe-Signature header.");
  // Signature verification needs no API key; a placeholder keeps the SDK happy when only the webhook secret is set.
  const verifier = new Stripe(optionalServerEnv("STRIPE_SECRET_KEY") ?? "sk_test_webhook_verification_only");
  try {
    return verifier.webhooks.constructEvent(rawBody, signature, secret);
  } catch {
    throw new WebhookError(400, "Invalid signature.");
  }
}

export class WebhookError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

type Outcome = { organizationId: string | null; result: string };

/** Apply a verified Stripe event. Idempotent: each event id is processed once. */
export async function handleStripeEvent(event: Stripe.Event): Promise<Outcome> {
  const db = createAdminClient();
  const { data: claimed, error } = await db
    .from("payment_events")
    .insert({ provider: "stripe", event_id: event.id, event_type: event.type, payload: event as unknown as NonNullable<Json> })
    .select("id")
    .maybeSingle();
  if (error?.code === "23505") return { organizationId: null, result: "duplicate" };
  if (error) throw new Error(error.message);

  let outcome: Outcome = { organizationId: null, result: "ignored" };
  let amount: number | null = null;
  let currency: string | null = null;

  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    const s = event.data.object as Stripe.Checkout.Session;
    const orgId = s.metadata?.organization_id ?? s.client_reference_id ?? null;
    amount = s.amount_total ?? null;
    currency = s.currency ?? null;
    if (orgId && s.payment_status === "paid") {
      outcome = await settle(orgId, "card", null, `Paid by card via Stripe Checkout (${s.id}).`);
    } else outcome = { organizationId: orgId, result: `checkout ${s.payment_status}` };
  } else if (event.type === "invoice.paid") {
    const inv = event.data.object as Stripe.Invoice;
    const orgId = inv.metadata?.organization_id ?? null;
    amount = inv.amount_paid ?? null;
    currency = inv.currency ?? null;
    if (orgId) outcome = await settle(orgId, "invoice", inv.number ?? null, `Stripe invoice ${inv.number ?? inv.id} paid.`);
  }

  await db
    .from("payment_events")
    .update({ organization_id: outcome.organizationId, result: outcome.result, amount_cents: amount, currency })
    .eq("id", claimed!.id);
  return outcome;
}

async function settle(orgId: string, method: "card" | "invoice", invoiceNumber: string | null, note: string): Promise<Outcome> {
  const db = createAdminClient();
  const { data, error } = await db.rpc("apply_provider_payment", {
    p_org_id: orgId,
    p_status: "paid",
    p_method: method,
    p_invoice_number: invoiceNumber ?? "",
    p_note: note,
  });
  if (error) throw new Error(error.message);
  const r = data as { activated: boolean };
  await logAudit({ actorUserId: null, action: "payment.stripe_paid", entity: "organizations", entityId: orgId, organizationId: orgId, after: { method, invoiceNumber } });
  // Paid releases the hold → invite the point person, exactly like a manual "Paid".
  if (r.activated) await onboardOrganization(orgId, null);
  return { organizationId: orgId, result: r.activated ? "paid_activated" : "paid" };
}
