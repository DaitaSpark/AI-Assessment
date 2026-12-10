"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSuperAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadAssociation } from "@/lib/signups/service";
import { orgAdminEmails } from "@/lib/org/notify";
import { sendEmail } from "@/lib/email/send";
import { formatSurveyDate } from "@/lib/dates";
import { env } from "@/lib/env";
import type { ActionState } from "@/lib/forms";
import { runSurveyScheduler } from "@/lib/survey/engine";
import { logAudit } from "@/lib/audit";

const schema = z.object({
  assessmentId: z.string().uuid(),
  decision: z.enum(["approve", "request_changes"]),
  notes: z.string().trim().max(2000).optional().default(""),
});

export async function reviewLaunch(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireSuperAdmin();
  const values = Object.fromEntries([...formData.entries()].filter(([, v]) => typeof v === "string")) as Record<string, string>;
  const parsed = schema.safeParse(values);
  if (!parsed.success) return { error: "Invalid request.", values };
  const { assessmentId, decision, notes } = parsed.data;
  if (decision === "request_changes" && !notes) {
    return { fieldErrors: { notes: "Tell the point person what needs to change." }, values };
  }

  const supabase = await createClient();
  const { data: a, error } = await supabase.rpc("review_assessment", { p_assessment_id: assessmentId, p_decision: decision, p_notes: notes });
  if (error || !a) return { error: error?.message ?? "Could not save the decision.", values };

  const { data: org } = await createAdminClient().from("organizations").select("id, name, association_id").eq("id", a.organization_id).single();
  if (org) {
    const association = await loadAssociation(org.association_id);
    const dates = `${formatSurveyDate(a.proposed_start, true)} – ${formatSurveyDate(a.proposed_end, true)}`;
    for (const to of await orgAdminEmails(org.id)) {
      await sendEmail({
        template: decision === "approve" ? "launch_approved" : "launch_changes_requested",
        to,
        subject: decision === "approve" ? `Your survey dates are confirmed: ${org.name}` : `Please update your survey dates: ${org.name}`,
        associationId: org.association_id,
        organizationId: org.id,
        content:
          decision === "approve"
            ? {
                heading: "Your survey is scheduled",
                paragraphs: [
                  `${org.name}'s AI Leadership Assessment survey is confirmed for ${dates}.`,
                  "Invitations go out automatically when the survey opens. You can follow responses in your portal.",
                  ...(notes ? [`Note from our team: ${notes}`] : []),
                ],
                button: { label: "Open your portal", url: `${env.siteUrl}/org` },
                branding: association.branding,
              }
            : {
                heading: "A quick change to your survey dates",
                paragraphs: [`We reviewed ${org.name}'s proposed survey dates (${dates}) and need a small change:`, notes],
                button: { label: "Update your dates", url: `${env.siteUrl}/org/schedule` },
                branding: association.branding,
              },
      });
    }
  }
  revalidatePath("/admin/launches");
  revalidatePath(`/admin/launches/${assessmentId}`);
  return { ok: true, message: decision === "approve" ? "Approved — the point person has been emailed." : "Changes requested — the point person has been emailed." };
}

export async function runSchedulerNow(): Promise<ActionState> {
  const { user } = await requireSuperAdmin();
  const s = await runSurveyScheduler();
  await logAudit({ actorUserId: user.id, action: "survey_scheduler.run", entity: "assessments", after: { ...s } });
  revalidatePath("/admin/launches", "layout");
  if (s.errors.length) return { error: `Scheduler ran with errors: ${s.errors.join("; ")}` };
  return {
    ok: true,
    message: `Scheduler ran: ${s.launched.length} launched, ${s.invitationsSent} invitations, ${s.remindersSent} reminders, ${s.closed.length} closed.`,
  };
}

/** Override: open an approved survey immediately instead of waiting for its start date. */
export async function startSurveyNow(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { user } = await requireSuperAdmin();
  const id = z.string().uuid().parse(formData.get("assessmentId"));
  const db = createAdminClient();
  const now = new Date().toISOString();
  const { data, error } = await db
    .from("assessments")
    .update({ proposed_start: now })
    .eq("id", id)
    .eq("status", "scheduled")
    .eq("approval_status", "approved")
    .gt("proposed_end", now)
    .select("id, organization_id, proposed_start")
    .maybeSingle();
  if (error) return { error: error.message };
  if (!data) return { error: "Only an approved, scheduled survey that hasn't ended can be started." };
  await logAudit({ actorUserId: user.id, action: "assessment.start_now", entity: "assessments", entityId: id, organizationId: data.organization_id });
  const s = await runSurveyScheduler();
  revalidatePath(`/admin/launches/${id}`);
  return { ok: true, message: `Survey opened — ${s.invitationsSent} invitations sent.` };
}

/** Override: close a live survey now. */
export async function closeSurveyNow(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { user } = await requireSuperAdmin();
  const id = z.string().uuid().parse(formData.get("assessmentId"));
  const db = createAdminClient();
  const now = new Date().toISOString();
  const { data } = await db.from("assessments").update({ proposed_end: now }).eq("id", id).eq("status", "live").select("id, organization_id").maybeSingle();
  if (!data) return { error: "Only a live survey can be closed." };
  await db.from("survey_invitations").update({ expires_at: now }).eq("assessment_id", id);
  await logAudit({ actorUserId: user.id, action: "assessment.close_now", entity: "assessments", entityId: id, organizationId: data.organization_id });
  await runSurveyScheduler();
  revalidatePath(`/admin/launches/${id}`);
  return { ok: true, message: "Survey closed." };
}
