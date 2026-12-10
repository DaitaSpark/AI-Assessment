/**
 * Stripe webhook → payment status, end to end against the dev DB (no network
 * calls to Stripe: events are signed locally with a test webhook secret).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import Stripe from "stripe";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { asAdmin, asUser, buildWorld, closePool, expectDenied, rows, withRollback } from "./db";

const SECRET = "whsec_test_" + randomUUID().replace(/-/g, "");
const suffix = randomUUID().slice(0, 8);
const ppEmail = `stripe-pp-${suffix}@test.invalid`;
let db: pg.Client;
let assocId = "";
let orgId = "";

const signer = new Stripe("sk_test_unused");

function sign(event: object) {
  const payload = JSON.stringify(event);
  return { payload, header: signer.webhooks.generateTestHeaderString({ payload, secret: SECRET }) };
}

async function post(body: string, signature?: string) {
  const { POST } = await import("@/app/api/webhooks/stripe/route");
  return POST(new Request("http://localhost/api/webhooks/stripe", { method: "POST", body, headers: signature ? { "stripe-signature": signature } : {} }));
}

const checkoutEvent = (id: string, org: string, status = "paid") => ({
  id,
  object: "event",
  type: "checkout.session.completed",
  data: { object: { id: `cs_test_${suffix}`, object: "checkout.session", payment_status: status, amount_total: 150000, currency: "usd", client_reference_id: org, metadata: { organization_id: org } } },
});

beforeAll(async () => {
  process.env.STRIPE_WEBHOOK_SECRET = SECRET;
  db = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL });
  await db.connect();
  assocId = (await db.query("insert into public.associations (name, slug) values ($1, $2) returning id", [`Stripe Test ${suffix}`, `stripe-test-${suffix}`])).rows[0].id;
  orgId = (
    await db.query(
      `insert into public.organizations (association_id, name, status, payment_status, amount_due_cents, point_person_name, point_person_email)
       values ($1, $2, 'awaiting_payment', 'awaiting_approval', 150000, 'Pat Payer', $3) returning id`,
      [assocId, `Paying Org ${suffix}`, ppEmail],
    )
  ).rows[0].id;
});

afterAll(async () => {
  await db.query("delete from public.payment_events where organization_id = $1 or event_id like $2", [orgId, `evt_${suffix}%`]);
  await db.query("delete from public.organizations where association_id = $1", [assocId]);
  await db.query("delete from public.associations where id = $1", [assocId]);
  const { rows: users } = await db.query("select id from public.profiles where email = $1", [ppEmail]);
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  for (const u of users) await admin.auth.admin.deleteUser(u.id);
  await db.end();
  await closePool();
});

describe("Stripe webhook", () => {
  it("rejects unsigned or badly signed requests", async () => {
    const { payload } = sign(checkoutEvent(`evt_${suffix}_bad`, orgId));
    expect((await post(payload)).status).toBe(400);
    expect((await post(payload, "t=1,v1=deadbeef")).status).toBe(400);
    const { rows: org } = await db.query("select payment_status from public.organizations where id = $1", [orgId]);
    expect(org[0].payment_status).toBe("awaiting_approval");
  });

  it("a paid checkout marks the org paid, releases the hold and invites the point person — once", async () => {
    const { payload, header } = sign(checkoutEvent(`evt_${suffix}_1`, orgId));
    const res = await post(payload, header);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ received: true, result: "paid_activated" });

    const { rows: org } = await db.query("select status, payment_status, payment_method, payment_notes from public.organizations where id = $1", [orgId]);
    expect(org[0]).toMatchObject({ status: "active", payment_status: "paid", payment_method: "card" });
    expect(org[0].payment_notes).toMatch(/Stripe Checkout/);
    const { rows: m } = await db.query(
      "select 1 from public.memberships m join public.profiles p on p.id = m.user_id where m.organization_id = $1 and m.role = 'org_admin' and p.email = $2",
      [orgId, ppEmail],
    );
    expect(m.length).toBe(1);

    // Stripe retries deliver the same event again → no double processing.
    const again = await post(payload, header);
    expect(await again.json()).toEqual({ received: true, result: "duplicate" });
    const { rows: ev } = await db.query("select result, amount_cents from public.payment_events where event_id = $1", [`evt_${suffix}_1`]);
    expect(ev).toEqual([{ result: "paid_activated", amount_cents: 150000 }]);
  });

  it("never downgrades a paid organization", async () => {
    const { rows: r } = await db.query("select public.apply_provider_payment($1, 'invoice_sent', 'invoice', 'INV-LATE', 'late event') as r", [orgId]);
    expect(r[0].r).toMatchObject({ ignored: true, payment_status: "paid" });
  });

  it("ignores unrelated events and unpaid checkouts", async () => {
    const other = sign({ id: `evt_${suffix}_2`, object: "event", type: "customer.created", data: { object: { id: "cus_x", object: "customer" } } });
    expect(await (await post(other.payload, other.header)).json()).toEqual({ received: true, result: "ignored" });
    const unpaid = sign(checkoutEvent(`evt_${suffix}_3`, orgId, "unpaid"));
    expect(await (await post(unpaid.payload, unpaid.header)).json()).toEqual({ received: true, result: "checkout unpaid" });
  });
});

describe("payment records are locked down", () => {
  it("only super admins read payment events; nobody but the service role applies provider payments", () =>
    withRollback(async (tx) => {
      const w = await buildWorld(tx);
      await asAdmin(tx);
      await tx.query("insert into public.payment_events (event_id, event_type, organization_id, payload) values ($1, 'x', $2, '{}')", [`evt_rls_${suffix}`, w.orgA1]);
      for (const u of [w.users.orgAdminA1, w.users.assocAdminA, w.users.stranger]) {
        await asUser(tx, u);
        expect(await rows(tx, "select id from public.payment_events where event_id = $1", [`evt_rls_${suffix}`])).toEqual([]);
        await expectDenied(tx, "select public.apply_provider_payment($1, 'paid', 'card')", [w.orgA1]);
      }
      await asUser(tx, w.users.superAdmin);
      expect((await rows(tx, "select id from public.payment_events where event_id = $1", [`evt_rls_${suffix}`])).length).toBe(1);
      await expectDenied(tx, "select public.apply_provider_payment($1, 'paid', 'card')", [w.orgA1]);
    }));
});
