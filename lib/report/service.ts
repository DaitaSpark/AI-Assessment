import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseSettings } from "@/lib/associations/branding";
import { generateReportContent, METHODOLOGY_VERSION, type ScoredResponse } from "@/lib/methodology";
import { cleanAnswers } from "@/lib/survey/instrument";
import { loadAssociation, platformAdminEmails } from "@/lib/signups/service";
import { sendEmail } from "@/lib/email/send";
import { logAudit } from "@/lib/audit";
import { env } from "@/lib/env";
import type { Json } from "@/lib/supabase/database.types";

/**
 * Generate (or regenerate) the draft report for a closed assessment.
 * Consultant-written fields are kept; a released report is never overwritten.
 */
export async function generateDraftReport(assessmentId: string, actorId: string | null = null): Promise<{ reportId: string; regenerated: boolean } | null> {
  const db = createAdminClient();
  const { data: a, error } = await db
    .from("assessments")
    .select("id, organization_id, status, proposed_start, proposed_end, organizations(name, associations(name, settings))")
    .eq("id", assessmentId)
    .single();
  if (error) throw new Error(error.message);
  if (a.status !== "closed") throw new Error("The survey hasn't closed yet.");

  const { data: existing } = await db.from("reports").select("id, status").eq("assessment_id", assessmentId).maybeSingle();
  if (existing?.status === "released") throw new Error("This report is released. Withdraw it before regenerating.");

  const [{ count: invited }, { data: responses, error: rErr }] = await Promise.all([
    db.from("survey_invitations").select("id", { count: "exact", head: true }).eq("assessment_id", assessmentId).neq("status", "opted_out"),
    db.from("survey_responses").select("answers, role_level, is_field, location").eq("assessment_id", assessmentId).not("completed_at", "is", null),
  ]);
  if (rErr) throw new Error(rErr.message);

  const settings = parseSettings(a.organizations?.associations?.settings);
  const content = generateReportContent({
    orgName: a.organizations?.name ?? "",
    associationName: a.organizations?.associations?.name ?? "",
    window: { start: a.proposed_start, end: a.proposed_end },
    invited: invited ?? 0,
    responses: (responses ?? []).map<ScoredResponse>((r) => ({ answers: cleanAnswers(r.answers), role_level: r.role_level, is_field: r.is_field, location: r.location })),
    minGroupSize: settings.minRespondentGroupSize,
  });

  const row = {
    assessment_id: assessmentId,
    organization_id: a.organization_id,
    status: "draft" as const,
    methodology_version: METHODOLOGY_VERSION,
    content: content as unknown as NonNullable<Json>,
    generated_at: content.generatedAt,
  };
  const { data: saved, error: sErr } = existing
    ? await db.from("reports").update(row).eq("id", existing.id).select("id").single()
    : await db.from("reports").insert(row).select("id").single();
  if (sErr) throw new Error(sErr.message);

  await logAudit({
    actorUserId: actorId,
    action: existing ? "report.regenerate" : "report.generate",
    entity: "reports",
    entityId: saved.id,
    organizationId: a.organization_id,
    after: { respondents: content.participation.completed, methodology: METHODOLOGY_VERSION },
  });
  if (!existing) {
    for (const to of await platformAdminEmails()) {
      await sendEmail({
        template: "admin_report_draft_ready",
        to,
        subject: `Draft report ready for review: ${content.orgName}`,
        organizationId: a.organization_id,
        content: {
          heading: "A draft report is ready",
          paragraphs: [
            `${content.orgName}'s survey closed with ${content.participation.completed} of ${content.participation.invited} responses (${content.participation.responseRate}%).`,
            "Review the draft, add the executive summary and recommendations, then release it to the organization.",
          ],
          button: { label: "Review draft", url: `${env.siteUrl}/admin/reports/${saved.id}` },
        },
      });
    }
  }
  return { reportId: saved.id, regenerated: !!existing };
}

/** Email the organization's admins and report viewers that the report is available. */
export async function notifyReportReleased(reportId: string, actorId: string) {
  const db = createAdminClient();
  const { data: r } = await db.from("reports").select("id, organization_id, organizations(name, association_id)").eq("id", reportId).single();
  if (!r?.organizations) return;
  const { data: members } = await db
    .from("memberships")
    .select("user_id")
    .eq("organization_id", r.organization_id)
    .in("role", ["org_admin", "report_viewer"]);
  const ids = [...new Set((members ?? []).map((m) => m.user_id))];
  const { data: profiles } = ids.length ? await db.from("profiles").select("email, full_name").in("id", ids) : { data: [] };
  const association = await loadAssociation(r.organizations.association_id);
  for (const p of profiles ?? []) {
    await sendEmail({
      template: "report_released",
      to: p.email,
      subject: `${r.organizations.name}'s AI Leadership Assessment report is ready`,
      associationId: association.id,
      organizationId: r.organization_id,
      createdBy: actorId,
      content: {
        heading: "Your assessment report is ready",
        paragraphs: [
          `${p.full_name ? `Hi ${p.full_name.split(" ")[0]}, ` : ""}${r.organizations.name}'s AI Leadership Assessment report has been released.`,
          `Sign in with ${p.email} to read it — we'll email you a secure one-time link.`,
        ],
        button: { label: "View the report", url: `${env.siteUrl}/login?next=/org/report` },
        branding: association.branding,
      },
    });
  }
}
