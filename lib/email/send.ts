import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { optionalServerEnv } from "@/lib/env";
import { renderEmail, type EmailContent } from "./render";

export type SendEmailInput = {
  template: string;
  to: string;
  subject: string;
  content: EmailContent;
  associationId?: string | null;
  organizationId?: string | null;
  createdBy?: string | null;
};

export type SendResult = { id: string | null; status: "sent" | "suppressed" | "failed" };

/**
 * Safe mode (default ON): only deliver to allow-listed domains/addresses.
 * Turn off in production with EMAIL_SAFE_MODE=false once Resend is verified.
 */
export function deliveryDecision(to: string): { deliver: boolean; reason?: string } {
  if (!optionalServerEnv("RESEND_API_KEY")) {
    return { deliver: false, reason: "No email provider configured (RESEND_API_KEY unset)" };
  }
  if (process.env.EMAIL_SAFE_MODE === "false") return { deliver: true };
  const allow = (process.env.EMAIL_ALLOWLIST ?? "daitaspark.com")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const addr = to.trim().toLowerCase();
  const domain = addr.split("@")[1] ?? "";
  if (allow.includes(addr) || allow.includes(domain)) return { deliver: true };
  return { deliver: false, reason: `Safe mode: ${domain} is not in EMAIL_ALLOWLIST` };
}

async function deliverViaResend(to: string, subject: string, html: string, text: string) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${optionalServerEnv("RESEND_API_KEY")}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: optionalServerEnv("EMAIL_FROM") ?? "DAIta Spark Assessments <assessments@daitaspark.com>",
      to: [to],
      subject,
      html,
      text,
    }),
  });
  const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
  if (!res.ok) throw new Error(body.message ?? `Resend HTTP ${res.status}`);
  return body.id ?? null;
}

/**
 * Record an email in the outbox and deliver it when allowed. Never throws for
 * delivery problems (the outbox row records the failure for the admin).
 */
export async function sendEmail(input: SendEmailInput): Promise<SendResult> {
  const { html, text } = renderEmail(input.content);
  const decision = deliveryDecision(input.to);
  const db = createAdminClient();

  const { data: row, error } = await db
    .from("email_outbox")
    .insert({
      template: input.template,
      to_email: input.to,
      subject: input.subject,
      html,
      text_body: text,
      status: decision.deliver ? "queued" : "suppressed",
      status_reason: decision.reason ?? null,
      association_id: input.associationId ?? null,
      organization_id: input.organizationId ?? null,
      created_by: input.createdBy ?? null,
    })
    .select("id")
    .single();
  if (error) {
    console.error("[email] outbox insert failed:", error.message);
    return { id: null, status: "failed" };
  }
  if (!decision.deliver) return { id: row.id, status: "suppressed" };

  try {
    const providerId = await deliverViaResend(input.to, input.subject, html, text);
    await db
      .from("email_outbox")
      .update({ status: "sent", provider_id: providerId, sent_at: new Date().toISOString() })
      .eq("id", row.id);
    return { id: row.id, status: "sent" };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await db.from("email_outbox").update({ status: "failed", status_reason: message }).eq("id", row.id);
    console.error("[email] delivery failed:", message);
    return { id: row.id, status: "failed" };
  }
}
