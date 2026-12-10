import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/** Emails of everyone holding `org_admin` for the organization. */
export async function orgAdminEmails(organizationId: string): Promise<string[]> {
  const db = createAdminClient();
  const { data } = await db.from("memberships").select("user_id").eq("role", "org_admin").eq("organization_id", organizationId);
  const ids = (data ?? []).map((m) => m.user_id);
  if (!ids.length) return [];
  const { data: profiles } = await db.from("profiles").select("email").in("id", ids);
  return (profiles ?? []).map((p) => p.email);
}
