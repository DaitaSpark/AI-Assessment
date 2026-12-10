import { handleStripeEvent, verifyStripeEvent, WebhookError } from "@/lib/payments/stripe";

export const dynamic = "force-dynamic";

/** Stripe → payment status. Configure in Stripe: endpoint `${SITE}/api/webhooks/stripe`. */
export async function POST(request: Request) {
  const body = await request.text();
  try {
    const event = verifyStripeEvent(body, request.headers.get("stripe-signature"));
    const outcome = await handleStripeEvent(event);
    return Response.json({ received: true, result: outcome.result });
  } catch (e) {
    if (e instanceof WebhookError) return new Response(e.message, { status: e.status });
    console.error("[stripe-webhook] failed", e);
    // 500 → Stripe retries later.
    return new Response("Webhook handler failed", { status: 500 });
  }
}
