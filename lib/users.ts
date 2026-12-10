import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Find or create an auth user (pre-created accounts: there is no public
 * self-signup of auth users). Server-only; callers must authorize first.
 */
export async function ensureAuthUser(email: string, fullName?: string | null): Promise<string> {
  const admin = createAdminClient();
  const normalized = email.trim().toLowerCase();

  const { data: existing, error } = await admin
    .from("profiles")
    .select("id, full_name")
    .ilike("email", normalized)
    .maybeSingle();
  if (error) throw new Error(`User lookup failed: ${error.message}`);
  if (existing) {
    if (fullName && !existing.full_name) {
      await admin.from("profiles").update({ full_name: fullName }).eq("id", existing.id);
    }
    return existing.id;
  }

  const { data, error: createError } = await admin.auth.admin.createUser({
    email: normalized,
    email_confirm: true,
    user_metadata: fullName ? { full_name: fullName } : {},
  });
  if (createError || !data.user) {
    throw new Error(`Could not create user ${normalized}: ${createError?.message ?? "unknown"}`);
  }
  return data.user.id;
}
