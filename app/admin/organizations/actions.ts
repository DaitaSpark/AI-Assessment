"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSuperAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { onboardOrganization } from "@/lib/signups/service";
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
