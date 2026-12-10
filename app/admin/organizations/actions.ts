"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSuperAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { loadAssociation, onboardOrganization } from "@/lib/signups/service";
import { createAdminClient } from "@/lib/supabase/admin";
import { ensureAuthUser } from "@/lib/users";
import { logAudit } from "@/lib/audit";
import { sendEmail } from "@/lib/email/send";
import { env } from "@/lib/env";
import { createCheckoutLink, sendStripeInvoice } from "@/lib/payments/stripe";
import { dbErrorMessage, type ActionState } from "@/lib/forms";

const schema = z.object({
  orgId: z.string().uuid(),
  status: z.enum(["not_required", "awaiting_approval", "invoice_sent", "paid", "waived"]),
  method: z.enum(["", "invoice", "card"]),
  invoice: z.string().max(80).optional().default(""),
  notes: z.string().max(2000).optional().default(""),
  amountDue: z.string().optional().default(""),
});

export async function updatePayment(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { user } = await requireSuperAdmin();
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Check the payment fields." };
  const v = parsed.data;
  const amount = v.amountDue.trim() === "" ? null : Math.round(Number(v.amountDue) * 100);
  if (amount != null && (!Number.isFinite(amount) || amount < 0)) return { error: "Amount due must be zero or more." };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("set_payment_status", {
    p_org_id: v.orgId,
    p_status: v.status,
    p_method: v.method || undefined,
    p_invoice: v.invoice,
    p_notes: v.notes,
    p_amount_due_cents: amount ?? undefined,
  });
  if (error) return { error: dbErrorMessage(error) };

  const result = data as { activated: boolean };
  if (result.activated) {
    try {
      await onboardOrganization(v.orgId, user.id);
    } catch (err) {
      return { error: `Payment saved and the hold released, but inviting the point person failed: ${err instanceof Error ? err.message : err}` };
    }
  }
  revalidatePath(`/admin/organizations/${v.orgId}`);
  revalidatePath("/admin/organizations");
  return {
    ok: true,
    message: result.activated
      ? "Payment saved. The hold is released and the point person has been invited."
      : "Payment details saved.",
  };
}

export async function resendPointPersonInvite(formData: FormData) {
  const { user } = await requireSuperAdmin();
  const orgId = z.string().uuid().parse(formData.get("orgId"));
  await onboardOrganization(orgId, user.id);
  revalidatePath(`/admin/organizations/${orgId}`);
}

// ---------------------------------------------------------------------------
// Organization admins — PROVISIONAL(§12.1): several org_admins per org; the
// Super Admin can add one, hand off the point-person role, or remove access.
// ---------------------------------------------------------------------------
const addAdminSchema = z.object({
  orgId: z.string().uuid(),
  name: z.string().trim().min(2, "Enter a name.").max(120),
  title: z.string().trim().max(120).optional().default(""),
  email: z.string().trim().toLowerCase().email("Enter a valid email address."),
  makePointPerson: z.string().optional().transform((v) => v === "on"),
});

export async function addOrgAdmin(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { user } = await requireSuperAdmin();
  const values = Object.fromEntries([...formData.entries()].filter(([, v]) => typeof v === "string")) as Record<string, string>;
  const parsed = addAdminSchema.safeParse(values);
  if (!parsed.success) {
    const fe: Record<string, string> = {};
    for (const i of parsed.error.issues) fe[String(i.path[0])] ??= i.message;
    return { fieldErrors: fe, values };
  }
  const { orgId, name, title, email, makePointPerson } = parsed.data;
  const db = createAdminClient();
  const { data: org } = await db.from("organizations").select("id, name, association_id, status").eq("id", orgId).single();
  if (!org) return { error: "Organization not found." };
  if (org.status !== "active") return { error: "The organization isn't active yet (payment hold)." };

  const userId = await ensureAuthUser(email, name);
  const { error } = await db.from("memberships").insert({ user_id: userId, role: "org_admin", organization_id: orgId, created_by: user.id });
  if (error && error.code !== "23505") return { error: dbErrorMessage(error), values };
  if (makePointPerson) {
    await db
      .from("organizations")
      .update({ point_person_name: name, point_person_title: title || null, point_person_email: email })
      .eq("id", orgId);
  }
  await logAudit({
    actorUserId: user.id,
    action: makePointPerson ? "organization.point_person_handoff" : "organization.add_admin",
    entity: "organizations",
    entityId: orgId,
    organizationId: orgId,
    associationId: org.association_id,
    after: { email, name },
  });

  const association = await loadAssociation(org.association_id);
  await sendEmail({
    template: "org_admin_invite",
    to: email,
    subject: `You've been added to ${org.name}'s AI Leadership Assessment`,
    associationId: org.association_id,
    organizationId: orgId,
    createdBy: user.id,
    content: {
      heading: `Welcome, ${name.split(" ")[0]}`,
      paragraphs: [
        `You've been made ${makePointPerson ? "the point person" : "an administrator"} for ${org.name}'s ${association.name} AI Leadership Assessment.`,
        "In the organization portal you can manage the roster, choose who can view the report, and schedule the survey.",
        `Sign in with ${email} — we'll email you a secure one-time link.`,
      ],
      button: { label: "Open the organization portal", url: `${env.siteUrl}/login?next=/org` },
      branding: association.branding,
    },
  });
  revalidatePath(`/admin/organizations/${orgId}`);
  return { ok: true, message: `${name} is now ${makePointPerson ? "the point person" : "an organization admin"} and has been emailed.` };
}

export async function removeOrgMembership(formData: FormData) {
  const { user } = await requireSuperAdmin();
  const id = z.string().uuid().parse(formData.get("membershipId"));
  const db = createAdminClient();
  const { data: m } = await db.from("memberships").select("id, role, organization_id, user_id").eq("id", id).single();
  if (!m?.organization_id) return;
  if (m.role === "org_admin") {
    const { count } = await db
      .from("memberships")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", m.organization_id)
      .eq("role", "org_admin");
    if ((count ?? 0) <= 1) return; // never leave an organization without an admin
  }
  // Use the signed-in client so the row trigger records the actor.
  const supabase = await createClient();
  await supabase.from("memberships").delete().eq("id", id);
  if (m.role === "report_viewer") {
    await db.from("people").update({ can_view_report: false }).eq("organization_id", m.organization_id).eq("user_id", m.user_id);
  }
  await logAudit({ actorUserId: user.id, action: `organization.remove_${m.role}`, entity: "memberships", entityId: id, organizationId: m.organization_id });
  revalidatePath(`/admin/organizations/${m.organization_id}`);
}

// ---------------------------------------------------------------------------
// Stripe (Phase 8) — optional; manual status above keeps working without it.
// ---------------------------------------------------------------------------
export async function stripeSendInvoice(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { user } = await requireSuperAdmin();
  const orgId = z.string().uuid().parse(formData.get("orgId"));
  try {
    const r = await sendStripeInvoice(orgId, user.id);
    revalidatePath(`/admin/organizations/${orgId}`);
    return { ok: true, message: `Stripe invoice ${r.number ?? ""} sent. Payment status is now “Invoice sent”; it switches to Paid automatically when Stripe confirms payment.` };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function stripeCheckoutLink(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { user } = await requireSuperAdmin();
  const orgId = z.string().uuid().parse(formData.get("orgId"));
  try {
    const r = await createCheckoutLink(orgId, user.id);
    const db = createAdminClient();
    const { data: org } = await db.from("organizations").select("name, association_id, point_person_email, point_person_name, amount_due_cents, currency").eq("id", orgId).single();
    if (org?.point_person_email && r.url) {
      const association = await loadAssociation(org.association_id);
      await sendEmail({
        template: "payment_link",
        to: org.point_person_email,
        subject: `Payment for ${org.name}'s AI Leadership Assessment`,
        associationId: org.association_id,
        organizationId: orgId,
        createdBy: user.id,
        content: {
          heading: "Complete your enrollment",
          paragraphs: [
            `${org.name}'s enrollment in the ${association.name} AI Leadership Assessment is confirmed. Use the secure link below to pay by card.`,
            "The link is valid for 24 hours. Reply to this email if you'd prefer an invoice.",
          ],
          button: { label: "Pay securely with Stripe", url: r.url },
          branding: association.branding,
        },
      });
    }
    revalidatePath(`/admin/organizations/${orgId}`);
    return { ok: true, message: `Card payment link created and emailed (valid until ${new Date(r.expiresAt).toLocaleString("en-US")}): ${r.url}` };
  } catch (e) {
    return { error: (e as Error).message };
  }
}
