"use server";

import { headers } from "next/headers";
import { signupSchema } from "@/lib/signups/schema";
import { submitSignup, type SignupOutcome } from "@/lib/signups/service";
import { getPublicAssociation } from "@/lib/associations/public";
import { formValues, zodFieldErrors, type ActionState } from "@/lib/forms";

export type JoinState = ActionState & { outcome?: SignupOutcome };

export async function submitJoin(_prev: JoinState, formData: FormData): Promise<JoinState> {
  const values = formValues(formData);

  // Honeypot: real people never fill this hidden field.
  if (values.website) return { outcome: { kind: "pending_review" } };

  const association = await getPublicAssociation(String(formData.get("slug") ?? ""));
  if (!association || !association.isActive) {
    return { error: "This sign-up page isn't accepting enrollments right now.", values };
  }

  const parsed = signupSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error), values };

  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip");
  try {
    const outcome = await submitSignup(association.id, parsed.data, {
      source: "self",
      ip,
      userAgent: h.get("user-agent"),
    });
    if (outcome.kind === "rate_limited") {
      return { error: "Too many sign-ups were submitted from your network. Please try again in an hour.", values };
    }
    return { ok: true, outcome };
  } catch (err) {
    console.error("[join] signup failed", err);
    return { error: "Something went wrong saving your sign-up. Please try again, or contact us if it keeps happening.", values };
  }
}
