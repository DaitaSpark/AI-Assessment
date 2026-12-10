import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseSettings } from "@/lib/associations/branding";
import { generateAggregateContent, METHODOLOGY_VERSION, type AggregateOrgInput } from "@/lib/methodology";
import { cleanAnswers } from "@/lib/survey/instrument";
import { logAudit } from "@/lib/audit";
import type { Json } from "@/lib/supabase/database.types";

/**
 * Recompute an association's aggregate snapshot from every organization whose
 * report is currently released (latest released assessment per organization).
 * Called after a report is released or withdrawn, and from the console.
 */
export async function recomputeAssociationAggregate(associationId: string, actorId: string | null = null) {
  const db = createAdminClient();
  const { data: assoc, error } = await db.from("associations").select("id, name, settings").eq("id", associationId).single();
  if (error) throw new Error(error.message);
  const settings = parseSettings(assoc.settings);

  const { data: reports, error: rErr } = await db
    .from("reports")
    .select("assessment_id, organization_id, released_at, organizations!inner(association_id)")
    .eq("status", "released")
    .eq("organizations.association_id", associationId)
    .order("released_at", { ascending: false });
  if (rErr) throw new Error(rErr.message);

  const latestByOrg = new Map<string, string>();
  for (const r of reports ?? []) if (!latestByOrg.has(r.organization_id)) latestByOrg.set(r.organization_id, r.assessment_id);

  const orgs: AggregateOrgInput[] = [];
  for (const assessmentId of latestByOrg.values()) {
    const [{ count: invited }, { data: responses }] = await Promise.all([
      db.from("survey_invitations").select("id", { count: "exact", head: true }).eq("assessment_id", assessmentId).neq("status", "opted_out"),
      db.from("survey_responses").select("answers, role_level, is_field").eq("assessment_id", assessmentId).not("completed_at", "is", null),
    ]);
    orgs.push({
      invited: invited ?? 0,
      responses: (responses ?? []).map((r) => ({ answers: cleanAnswers(r.answers), role_level: r.role_level, is_field: r.is_field, location: null })),
    });
  }

  const content = generateAggregateContent({
    associationName: assoc.name,
    orgs,
    minOrgGroupSize: settings.minOrgGroupSize,
    minRespondentGroupSize: settings.minRespondentGroupSize,
  });
  const { error: uErr } = await db.from("association_aggregates").upsert(
    {
      association_id: associationId,
      org_count: content.orgCount,
      respondent_count: content.respondentCount,
      min_org_group_size: settings.minOrgGroupSize,
      methodology_version: METHODOLOGY_VERSION,
      content: content as unknown as NonNullable<Json>,
      computed_at: content.computedAt,
    },
    { onConflict: "association_id" },
  );
  if (uErr) throw new Error(uErr.message);
  await logAudit({
    actorUserId: actorId,
    action: "association_aggregate.recompute",
    entity: "associations",
    entityId: associationId,
    associationId,
    after: { orgs: content.orgCount, respondents: content.respondentCount },
  });
  return content;
}
