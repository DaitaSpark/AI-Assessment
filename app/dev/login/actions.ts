"use server";

import { notFound, redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { isDevLoginEnabled } from "@/lib/env";
import { DEMO_USERS } from "@/lib/demo/demo-data";

/**
 * DEV ONLY. Signs in as a seeded demo user without email by generating a
 * magic-link token server-side and verifying it immediately.
 * Disabled unless NODE_ENV=development AND ENABLE_DEV_LOGIN=true.
 */
export async function devSignIn(formData: FormData) {
  if (!isDevLoginEnabled()) notFound();

  const email = String(formData.get("email") ?? "");
  if (!DEMO_USERS.some((u) => u.email === email)) notFound();

  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error || !data.properties?.hashed_token) {
    throw new Error(`Dev sign-in failed (did you run "npm run db:seed"?): ${error?.message}`);
  }

  const supabase = await createClient();
  const { error: verifyError } = await supabase.auth.verifyOtp({
    type: "email",
    token_hash: data.properties.hashed_token,
  });
  if (verifyError) throw new Error(`Dev sign-in verify failed: ${verifyError.message}`);

  redirect("/");
}
