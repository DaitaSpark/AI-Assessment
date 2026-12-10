import "server-only";
import type { Json } from "@/lib/supabase/database.types";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Record a semantic admin action (e.g. "signup.approve", "report.release").
 * Row-level changes on admin tables are already captured by DB triggers; use
 * this for actions that span tables or happen through the service role.
 * Never throws — auditing must not break the user's action — but logs loudly.
 */
export async function logAudit(entry: {
  actorUserId: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  associationId?: string | null;
  organizationId?: string | null;
  before?: Json | null;
  after?: Json | null;
}) {
  const { error } = await createAdminClient()
    .from("audit_log")
    .insert({
      actor_user_id: entry.actorUserId,
      actor_role: entry.actorUserId ? "authenticated" : "system",
      action: entry.action,
      entity: entry.entity,
      entity_id: entry.entityId ?? null,
      association_id: entry.associationId ?? null,
      organization_id: entry.organizationId ?? null,
      before: entry.before ?? null,
      after: entry.after ?? null,
    });
  if (error) console.error("[audit] failed to record", entry.action, error.message);
}
