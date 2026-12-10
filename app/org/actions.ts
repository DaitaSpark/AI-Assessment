"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { CURRENT_ORG_COOKIE, getOrgContext, requireOrgAdmin } from "@/lib/org/context";
import { dbErrorMessage, formValues, zodFieldErrors, type ActionState } from "@/lib/forms";
import { personRecordSchema, personSchema, type PersonInput } from "@/lib/roster/schema";
import { revokeViewerForDeleted, syncReportViewerAccess } from "@/lib/roster/service";
import { computeCoverage } from "@/lib/roster/coverage";
import { DEFAULT_LAUNCH_RULES, evaluateLaunchRules } from "@/lib/launch/rules";
import { formatSurveyDate, surveyClosesAt, surveyOpensAt } from "@/lib/dates";
import { loadAssociation, platformAdminEmails } from "@/lib/signups/service";
import { sendEmail } from "@/lib/email/send";
import { logAudit } from "@/lib/audit";
import { env } from "@/lib/env";
import type { Json } from "@/lib/supabase/database.types";

export async function switchOrganization(formData: FormData) {
  const ctx = await getOrgContext();
  const id = String(formData.get("organizationId") ?? "");
  if (!ctx.orgs.some((o) => o.id === id)) return;
  (await cookies()).set(CURRENT_ORG_COOKIE, id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/" });
  revalidatePath("/org", "layout");
}

// ---------------------------------------------------------------------------
// Roster
// ---------------------------------------------------------------------------
function toRow(p: PersonInput) {
  return {
    full_name: p.fullName,
    title: p.title,
    email: p.email,
    role_level: p.roleLevel,
    location: p.location,
    is_field: p.isField,
    can_view_report: p.canViewReport,
    is_participant: p.isParticipant,
  };
}

export async function savePerson(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireOrgAdmin();
  const values = formValues(formData);
  const parsed = personSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error), values, error: "Please fix the highlighted fields." };

  const supabase = await createClient();
  const id = values.id || null;
  const row = toRow(parsed.data);
  const res = id
    ? await supabase.from("people").update(row).eq("id", id).eq("organization_id", ctx.org.id).select("id").single()
    : await supabase.from("people").insert({ ...row, organization_id: ctx.org.id }).select("id").single();
  if (res.error) {
    if (res.error.code === "23505") {
      return { fieldErrors: { email: "Someone with this email is already on the roster." }, values, error: "Please fix the highlighted fields." };
    }
    return { error: dbErrorMessage(res.error), values };
  }
  await syncReportViewerAccess(ctx.org.id, ctx.user.id, [res.data.id]);
  revalidatePath("/org", "layout");
  return { ok: true, message: id ? `Saved ${parsed.data.fullName}.` : `Added ${parsed.data.fullName} to the roster.` };
}

export async function deletePeople(ids: string[]): Promise<ActionState> {
  const ctx = await requireOrgAdmin();
  const clean = z.array(z.uuid()).max(5000).safeParse(ids);
  if (!clean.success || !clean.data.length) return { error: "Nothing selected." };

  const supabase = await createClient();
  const { data: removed, error } = await supabase
    .from("people")
    .delete()
    .eq("organization_id", ctx.org.id)
    .in("id", clean.data)
    .select("id, user_id, email");
  if (error) return { error: dbErrorMessage(error) };

  // Keep the point person's own admin access; drop report-viewer access only.
  await revokeViewerForDeleted(ctx.org.id, (removed ?? []).map((r) => r.user_id).filter((x): x is string => !!x));
  revalidatePath("/org", "layout");
  const n = removed?.length ?? 0;
  return { ok: true, message: `Removed ${n} ${n === 1 ? "person" : "people"}.` };
}

export async function toggleReportViewer(personId: string, value: boolean): Promise<ActionState> {
  const ctx = await requireOrgAdmin();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("people")
    .update({ can_view_report: value })
    .eq("id", personId)
    .eq("organization_id", ctx.org.id)
    .select("id, full_name")
    .single();
  if (error) return { error: dbErrorMessage(error) };
  await syncReportViewerAccess(ctx.org.id, ctx.user.id, [data.id]);
  revalidatePath("/org", "layout");
  return { ok: true, message: value ? `${data.full_name} can view the final report.` : `${data.full_name} can no longer view the report.` };
}

const importSchema = z.object({
  people: z.array(personRecordSchema).min(1).max(5000),
  onDuplicate: z.enum(["skip", "update"]),
});

export type ImportResult = ActionState & { added?: number; updated?: number; skipped?: number };

/** Bulk import from a mapped spreadsheet. Rows are re-validated here — never trust the browser. */
export async function importRoster(input: { people: unknown[]; onDuplicate: "skip" | "update" }): Promise<ImportResult> {
  const ctx = await requireOrgAdmin();
  const raw = { onDuplicate: input.onDuplicate, people: input.people };
  const parsed = importSchema.safeParse(raw);
  if (!parsed.success) return { error: `Some rows are invalid: ${parsed.error.issues[0]?.message ?? "unknown error"}` };

  // Duplicates inside the file: last one wins.
  const byEmail = new Map<string, PersonInput>();
  for (const p of parsed.data.people) byEmail.set(p.email, p);

  const supabase = await createClient();
  const { data: existing, error: exErr } = await supabase.from("people").select("id, email").eq("organization_id", ctx.org.id);
  if (exErr) return { error: dbErrorMessage(exErr) };
  const existingByEmail = new Map((existing ?? []).map((e) => [e.email, e.id]));

  const toInsert = [...byEmail.values()].filter((p) => !existingByEmail.has(p.email)).map((p) => ({ ...toRow(p), organization_id: ctx.org.id }));
  const toUpdate = [...byEmail.values()].filter((p) => existingByEmail.has(p.email));

  const touched: string[] = [];
  for (let i = 0; i < toInsert.length; i += 500) {
    const { data, error } = await supabase.from("people").insert(toInsert.slice(i, i + 500)).select("id");
    if (error) return { error: dbErrorMessage(error) };
    touched.push(...(data ?? []).map((d) => d.id));
  }
  let updated = 0;
  if (parsed.data.onDuplicate === "update") {
    for (const p of toUpdate) {
      const id = existingByEmail.get(p.email)!;
      const { error } = await supabase.from("people").update(toRow(p)).eq("id", id);
      if (error) return { error: dbErrorMessage(error) };
      touched.push(id);
      updated++;
    }
  }
  await syncReportViewerAccess(ctx.org.id, ctx.user.id, touched);
  await logAudit({
    actorUserId: ctx.user.id,
    action: "roster.import",
    entity: "organizations",
    entityId: ctx.org.id,
    organizationId: ctx.org.id,
    associationId: ctx.org.association_id,
    after: { added: toInsert.length, updated, skipped: toUpdate.length - updated },
  });
  revalidatePath("/org", "layout");
  return {
    ok: true,
    added: toInsert.length,
    updated,
    skipped: toUpdate.length - updated,
    message: `Imported: ${toInsert.length} added, ${updated} updated, ${toUpdate.length - updated} skipped (already on the roster).`,
  };
}

// ---------------------------------------------------------------------------
// Survey window
// ---------------------------------------------------------------------------
const windowSchema = z
  .object({
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a start date."),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose an end date."),
  })
  .refine((v) => v.endDate > v.startDate, { path: ["endDate"], message: "The end date must be after the start date." });

export async function proposeSurveyWindow(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireOrgAdmin();
  const values = formValues(formData);
  const parsed = windowSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error), values };

  const start = surveyOpensAt(parsed.data.startDate);
  const end = surveyClosesAt(parsed.data.endDate);
  if (start.getTime() <= Date.now()) return { fieldErrors: { startDate: "Choose a date in the future." }, values };

  const supabase = await createClient();
  const { data: assessment, error } = await supabase
    .rpc("propose_assessment_window", { p_organization_id: ctx.org.id, p_start: start.toISOString(), p_end: end.toISOString() });
  if (error || !assessment) return { error: error && (error.code === "22023" || error.code === "P0001") ? capitalize(error.message) + "." : dbErrorMessage(error), values };

  // Evaluate the (currently disabled) auto-approval rules for the reviewer.
  const { data: people } = await supabase.from("people").select("role_level, location, is_field, is_participant").eq("organization_id", ctx.org.id);
  const settings = ctx.association?.settings;
  const coverage = computeCoverage(people ?? [], {
    minParticipants: settings?.minParticipants ?? DEFAULT_LAUNCH_RULES.minParticipants,
    minFieldShare: settings?.minFieldShare ?? DEFAULT_LAUNCH_RULES.minFieldShare,
  });
  const ruleCheck = evaluateLaunchRules(
    { participants: coverage.participants, fieldShare: coverage.fieldShare, start, end },
    { ...DEFAULT_LAUNCH_RULES, minParticipants: settings?.minParticipants ?? 10, minFieldShare: settings?.minFieldShare ?? 0.3 },
  );
  await createAdminClient()
    .from("assessments")
    .update({ rule_check: ruleCheck as unknown as Json })
    .eq("id", assessment.id);

  const association = ctx.association ? await loadAssociation(ctx.association.id) : null;
  for (const to of await platformAdminEmails()) {
    await sendEmail({
      template: "admin_launch_review_needed",
      to,
      subject: `Survey launch to review: ${ctx.org.name}`,
      associationId: ctx.org.association_id,
      organizationId: ctx.org.id,
      createdBy: ctx.user.id,
      content: {
        heading: "A survey window needs approval",
        paragraphs: [
          `${ctx.org.name}${association ? ` (${association.name})` : ""} proposed ${formatSurveyDate(start)} – ${formatSurveyDate(end)}.`,
          `${coverage.participants} participants, ${Math.round(coverage.fieldShare * 100)}% field. Auto-approval rules: ${ruleCheck.passed ? "all passed" : "not all passed"} (auto-approval is off).`,
        ],
        button: { label: "Review launch", url: `${env.siteUrl}/admin/launches/${assessment.id}` },
      },
    });
  }

  revalidatePath("/org", "layout");
  return { ok: true, message: "Thanks — your survey dates were sent to our team for approval. We'll email you once they're confirmed." };
}

function capitalize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

