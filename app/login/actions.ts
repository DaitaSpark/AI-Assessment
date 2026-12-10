"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { env } from "@/lib/env";
import { safeNextPath } from "@/lib/auth/redirects";

export type LoginState = { status: "idle" | "sent" | "error"; message?: string };

const schema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address."),
  next: z.string().optional(),
});

/**
 * Sends a magic link. Accounts are pre-created (invites / sign-up approval),
 * so shouldCreateUser is false: unknown emails never get an account.
 * The response is identical whether or not the email exists, to avoid
 * revealing who has access.
 */
export async function sendMagicLink(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = schema.safeParse({
    email: formData.get("email"),
    next: formData.get("next") ?? undefined,
  });
  if (!parsed.success) {
    return { status: "error", message: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const next = safeNextPath(parsed.data.next, "/");
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: parsed.data.email,
    options: {
      shouldCreateUser: false,
      emailRedirectTo: `${env.siteUrl}/auth/confirm?next=${encodeURIComponent(next)}`,
    },
  });

  if (error) {
    // Rate limiting is worth surfacing; "user not found" is not (enumeration).
    if (error.status === 429) {
      return {
        status: "error",
        message: "Too many sign-in emails were requested. Please wait a few minutes and try again.",
      };
    }
    console.warn("[login] signInWithOtp:", error.status, error.code);
  }

  return {
    status: "sent",
    message: "If that email has access, a sign-in link is on its way. Check your inbox.",
  };
}
