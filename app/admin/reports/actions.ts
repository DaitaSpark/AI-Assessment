"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSuperAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { generateDraftReport, notifyReportReleased } from "@/lib/report/service";
import { logAudit } from "@/lib/audit";
import { createAdminClient } from "@/lib/supabase/admin";
import { recomputeAssociationAggregate } from "@/lib/aggregates/service";
import type { ActionState } from "@/lib/forms";

const textSchema = z.object({
  reportId: z.string().uuid(),
  executiveSummary: z.string().max(20000),
  recommendations: z.string().max(20000),
  showComments: z.string().optional().transform((v) => v === "on"),
});

export async function saveReportText(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireSuperAdmin();
  const parsed = textSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Invalid input." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("reports")
    .update({ executive_summary: parsed.data.executiveSummary, recommendations: parsed.data.recommendations, show_comments: parsed.data.showComments })
    .eq("id", parsed.data.reportId);
  if (error) return { error: error.message };
  revalidatePath(`/admin/reports/${parsed.data.reportId}`);
  return { ok: true, message: "Saved." };
}

export async function regenerateReport(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { user } = await requireSuperAdmin();
  const assessmentId = z.string().uuid().parse(formData.get("assessmentId"));
  try {
    const r = await generateDraftReport(assessmentId, user.id);
    if (r) revalidatePath(`/admin/reports/${r.reportId}`);
    revalidatePath("/admin/reports");
    return { ok: true, message: "Draft regenerated from the latest responses." };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function setReportRelease(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { user } = await requireSuperAdmin();
  const reportId = z.string().uuid().parse(formData.get("reportId"));
  const release = formData.get("release") === "true";
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("set_report_release", { p_report_id: reportId, p_release: release });
  if (error || !data) {
    const msg = error?.message ?? "Could not update the report.";
    return { error: msg.charAt(0).toUpperCase() + msg.slice(1) + (msg.endsWith(".") ? "" : ".") };
  }
  await logAudit({ actorUserId: user.id, action: release ? "report.release" : "report.withdraw", entity: "reports", entityId: reportId, organizationId: data.organization_id });
  if (release) await notifyReportReleased(reportId, user.id);
  // Keep the association's aggregate in step (released reports only).
  try {
    const { data: org } = await createAdminClient().from("organizations").select("association_id").eq("id", data.organization_id).single();
    if (org) await recomputeAssociationAggregate(org.association_id, user.id);
  } catch (e) {
    console.error("[reports] aggregate recompute failed", e);
  }
  revalidatePath(`/admin/reports/${reportId}`);
  revalidatePath("/admin/reports");
  return { ok: true, message: release ? "Released — the organization's admins and report viewers have been emailed." : "Report withdrawn from the organization portal." };
}
