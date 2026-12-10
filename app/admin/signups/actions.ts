"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireReviewerFor } from "@/lib/auth/reviewer";
import { requireSuperAdmin } from "@/lib/auth/session";
import { approveSignup, rejectSignup, submitSignup } from "@/lib/signups/service";
import { REJECTION_REASONS, signupSchema, type RejectionReason } from "@/lib/signups/schema";
import { formValues, zodFieldErrors, type ActionState } from "@/lib/forms";

async function signupAssociation(signupId: string) {
  const { data } = await createAdminClient().from("signups").select("association_id").eq("id", signupId).maybeSingle();
  if (!data) throw new Error("Sign-up not found.");
  return data.association_id;
}

function revalidateQueues() {
  revalidatePath("/admin/signups", "layout");
  revalidatePath("/admin/organizations", "layout");
  revalidatePath("/association", "layout");
}

const OUTCOME_MESSAGE: Record<string, string> = {
  enrolled_free: "Approved and enrolled. The point person has been invited.",
  enrolled_payment: "Approved and enrolled at a paid tier — it is now waiting for payment approval.",
  duplicate: "This organization was already enrolled, so the sign-up was marked as a duplicate.",
  enrollment_closed: "Enrollment is full (the last tier is capped). Raise the tier limit, then approve again.",
  pending_review: "Saved for review.",
};

export async function approveSignupAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const signupId = z.string().uuid().parse(formData.get("signupId"));
  const { user } = await requireReviewerFor(await signupAssociation(signupId));
  try {
    const outcome = await approveSignup(signupId, user.id);
    revalidateQueues();
    return { ok: true, message: OUTCOME_MESSAGE[outcome.kind] ?? "Done." };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Approval failed." };
  }
}

export async function rejectSignupAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const signupId = z.string().uuid().parse(formData.get("signupId"));
  const { user } = await requireReviewerFor(await signupAssociation(signupId));
  const reason = String(formData.get("reason") ?? "") as RejectionReason;
  const note = String(formData.get("note") ?? "").slice(0, 1000);
  if (!(reason in REJECTION_REASONS)) return { error: "Choose a reason." };
  if (reason === "other" && note.trim().length < 5) return { error: "Write a short note for the applicant." };
  try {
    await rejectSignup(signupId, user.id, reason, note);
    revalidateQueues();
    return { ok: true, message: "Rejected. The applicant has been emailed." };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Rejection failed." };
  }
}

/** Super Admin enters a sign-up on an organization's behalf (§3B). */
export async function createSignupOnBehalf(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { user } = await requireSuperAdmin();
  const values = formValues(formData);
  const associationId = z.string().uuid().safeParse(values.associationId);
  if (!associationId.success) return { fieldErrors: { associationId: "Choose an association." }, values };
  const parsed = signupSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error), values };
  try {
    const outcome = await submitSignup(associationId.data, parsed.data, {
      source: "admin",
      actorId: user.id,
      skipVerification: values.skipVerification === "on",
    });
    revalidateQueues();
    return { ok: true, message: OUTCOME_MESSAGE[outcome.kind] ?? "Saved." };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Could not save.", values };
  }
}
