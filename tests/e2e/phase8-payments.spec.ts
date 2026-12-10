import { test, expect } from "@playwright/test";
import { DEMO, loginAs, open, sql } from "./helpers";

test("payments: Stripe is optional and the webhook endpoint is protected", async ({ page, request }) => {
  // Without STRIPE_WEBHOOK_SECRET the endpoint refuses events (never trusts unsigned input).
  const res = await request.post("/api/webhooks/stripe", { data: { id: "evt_x", type: "checkout.session.completed" } });
  expect([400, 503]).toContain(res.status());

  const [o] = await sql<{ id: string }>("select id from public.organizations where name = 'Richardson Management Group'");
  await sql("update public.organizations set payment_status = 'awaiting_approval' where id = $1", [o.id]);
  try {
    await loginAs(page, DEMO.superAdmin);
    await open(page, `/admin/organizations/${o.id}`);
    await expect(page.getByText("Online payment (Stripe)")).toBeVisible();
    await expect(page.getByText(/Stripe isn.t connected yet/)).toBeVisible();
  } finally {
    await sql("update public.organizations set payment_status = 'not_required' where id = $1", [o.id]);
  }

  await open(page, "/pay/thanks");
  await expect(page.getByRole("heading", { name: /payment received/i })).toBeVisible();
  await open(page, "/pay/cancelled");
  await expect(page.getByRole("heading", { name: "Payment not completed" })).toBeVisible();
});
