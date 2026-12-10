import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { ensureAuthUser } from "@/lib/users";
import { logAudit } from "@/lib/audit";

/**
 * Keep report-viewer portal access in step with the roster's "Can view final
 * report" switch: flagged people get an account + report_viewer membership;
 * unflagged people lose the report_viewer membership (an org_admin keeps their
 * admin access). Call after any roster write. Server-only: the caller must
 * already have authorized the user as this org's admin.
 */
export async function syncReportViewerAccess(organizationId: string, actorId: string | null, personIds?: string[]) {
  const db = createAdminClient();
  let q = db.from("people").select("id, email, full_name, can_view_report, user_id").eq("organization_id", organizationId);
  if (personIds?.length) q = q.in("id", personIds);
  const { data: people, error } = await q;
  if (error) throw new Error(error.message);

  const { data: existing } = await db
    .from("memberships")
    .select("id, user_id")
    .eq("organization_id", organizationId)
    .eq("role", "report_viewer");
  const viewerByUser = new Map((existing ?? []).map((m) => [m.user_id, m.id]));

  for (const p of people ?? []) {
    if (p.can_view_report) {
      const userId = p.user_id ?? (await ensureAuthUser(p.email, p.full_name));
      if (!p.user_id) await db.from("people").update({ user_id: userId }).eq("id", p.id);
      if (!viewerByUser.has(userId)) {
        const { error: mErr } = await db
          .from("memberships")
          .insert({ user_id: userId, role: "report_viewer", organization_id: organizationId, created_by: actorId });
        if (mErr && mErr.code !== "23505") throw new Error(`Could not grant report access: ${mErr.message}`);
        viewerByUser.set(userId, "new");
        await logAudit({
          actorUserId: actorId,
          action: "report_viewer.grant",
          entity: "people",
          entityId: p.id,
          organizationId,
          after: { email: p.email },
        });
      }
    } else if (p.user_id && viewerByUser.has(p.user_id)) {
      await db.from("memberships").delete().eq("id", viewerByUser.get(p.user_id)!);
      viewerByUser.delete(p.user_id);
      await logAudit({
        actorUserId: actorId,
        action: "report_viewer.revoke",
        entity: "people",
        entityId: p.id,
        organizationId,
        before: { email: p.email },
      });
    }
  }
}

/** Remove report-viewer access for people about to be deleted from the roster. */
export async function revokeViewerForDeleted(organizationId: string, userIds: string[]) {
  if (!userIds.length) return;
  await createAdminClient()
    .from("memberships")
    .delete()
    .eq("organization_id", organizationId)
    .eq("role", "report_viewer")
    .in("user_id", userIds);
}
