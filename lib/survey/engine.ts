import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadAssociation, type Association } from "@/lib/signups/service";
import { sendEmail } from "@/lib/email/send";
import { logAudit } from "@/lib/audit";
import { env } from "@/lib/env";
import { formatSurveyDate } from "@/lib/dates";
import { INSTRUMENT_VERSION } from "./instrument";
import { generateSurveyToken } from "./tokens";
import { reminderSchedule, remindersDue } from "./schedule";
import { generateDraftReport } from "@/lib/report/service";

type Db = ReturnType<typeof createAdminClient>;

export type SchedulerSummary = {
  launched: string[];
  invitationsSent: number;
  remindersSent: number;
  closed: string[];
  errors: string[];
};

/**
 * One scheduler tick: launch due surveys, send invitations, send due
 * reminders, close finished surveys. Idempotent and safe to run concurrently
 * (state transitions are claimed with conditional updates). Called by the
 * Vercel cron route and by the Super Admin "Run scheduler now" button.
 */
export async function runSurveyScheduler(now = new Date()): Promise<SchedulerSummary> {
  const db = createAdminClient();
  const summary: SchedulerSummary = { launched: [], invitationsSent: 0, remindersSent: 0, closed: [], errors: [] };
  const step = async (name: string, fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (e) {
      console.error(`[survey-scheduler] ${name} failed`, e);
      summary.errors.push(`${name}: ${(e as Error).message}`);
    }
  };
  await step("launch", () => launchDue(db, now, summary));
  await step("invitations", () => sendPendingInvitations(db, now, summary));
  await step("reminders", () => sendDueReminders(db, now, summary));
  await step("close", () => closeDue(db, now, summary));
  return summary;
}

type OrgInfo = { id: string; name: string; association: Association };
const orgCache = new Map<string, Promise<OrgInfo>>();
async function orgInfo(db: Db, organizationId: string): Promise<OrgInfo> {
  if (!orgCache.has(organizationId)) {
    orgCache.set(
      organizationId,
      (async () => {
        const { data, error } = await db.from("organizations").select("id, name, association_id").eq("id", organizationId).single();
        if (error) throw new Error(error.message);
        return { id: data.id, name: data.name, association: await loadAssociation(data.association_id) };
      })(),
    );
    // keep the cache per process small and fresh
    setTimeout(() => orgCache.delete(organizationId), 60_000).unref?.();
  }
  return orgCache.get(organizationId)!;
}

async function launchDue(db: Db, now: Date, summary: SchedulerSummary) {
  const { data: due, error } = await db
    .from("assessments")
    .select("id, organization_id, proposed_end")
    .eq("status", "scheduled")
    .eq("approval_status", "approved")
    .lte("proposed_start", now.toISOString())
    .gt("proposed_end", now.toISOString());
  if (error) throw new Error(error.message);

  for (const a of due ?? []) {
    // Claim the launch (only one scheduler run wins).
    const { data: claimed } = await db
      .from("assessments")
      .update({ status: "live", launched_at: now.toISOString(), instrument_version: INSTRUMENT_VERSION })
      .eq("id", a.id)
      .eq("status", "scheduled")
      .select("id")
      .maybeSingle();
    if (!claimed) continue;

    const { data: people, error: pErr } = await db
      .from("people")
      .select("id")
      .eq("organization_id", a.organization_id)
      .eq("is_participant", true);
    if (pErr) throw new Error(pErr.message);
    const rows = (people ?? []).map((p) => ({
      assessment_id: a.id,
      organization_id: a.organization_id,
      person_id: p.id,
      token: generateSurveyToken(),
      expires_at: a.proposed_end!,
    }));
    for (let i = 0; i < rows.length; i += 500) {
      const { error: iErr } = await db.from("survey_invitations").upsert(rows.slice(i, i + 500), { onConflict: "assessment_id,person_id", ignoreDuplicates: true });
      if (iErr) throw new Error(iErr.message);
    }
    await logAudit({
      actorUserId: null,
      action: "assessment.launch",
      entity: "assessments",
      entityId: a.id,
      organizationId: a.organization_id,
      after: { invitations: rows.length },
    });
    summary.launched.push(a.id);
  }
}

async function sendPendingInvitations(db: Db, now: Date, summary: SchedulerSummary) {
  const { data: pending, error } = await db
    .from("survey_invitations")
    .select("id, token, organization_id, person_id, expires_at, assessments!inner(status), people(full_name, email)")
    .eq("status", "pending")
    .eq("assessments.status", "live")
    .limit(2000);
  if (error) throw new Error(error.message);

  for (const inv of pending ?? []) {
    if (!inv.people) continue;
    // Claim before sending so concurrent runs don't double-send.
    const { data: claimed } = await db
      .from("survey_invitations")
      .update({ status: "sent", sent_at: now.toISOString() })
      .eq("id", inv.id)
      .eq("status", "pending")
      .select("id")
      .maybeSingle();
    if (!claimed) continue;
    const org = await orgInfo(db, inv.organization_id);
    await sendEmail({
      template: "survey_invitation",
      to: inv.people.email,
      subject: `${org.name}: share your view on AI (about 10 minutes)`,
      associationId: org.association.id,
      organizationId: org.id,
      content: {
        preheader: "Your confidential AI Leadership Assessment survey",
        heading: `Hi ${inv.people.full_name.split(" ")[0]}, we'd value your perspective`,
        paragraphs: [
          `${org.name} is taking part in the ${org.association.name} AI Leadership Assessment with DAIta Spark, and your input matters — whatever your role.`,
          "The survey takes about 10 minutes on your phone or computer. Your answers are confidential: they're combined with everyone else's and never shown individually.",
          `The survey closes ${formatSurveyDate(inv.expires_at, true)}.`,
        ],
        button: { label: "Start the survey", url: `${env.siteUrl}/s/${inv.token}` },
        footnote: "This link is personal to you — please don't forward it.",
        branding: org.association.branding,
      },
    });
    if (inv.person_id) await db.from("people").update({ status: "invited" }).eq("id", inv.person_id).eq("status", "not_invited");
    summary.invitationsSent++;
  }
}

async function sendDueReminders(db: Db, now: Date, summary: SchedulerSummary) {
  const { data: live, error } = await db
    .from("assessments")
    .select("id, organization_id, launched_at, proposed_end, reminder_days, reminder_days_before_close")
    .eq("status", "live")
    .gt("proposed_end", now.toISOString());
  if (error) throw new Error(error.message);

  for (const a of live ?? []) {
    if (!a.launched_at || !a.proposed_end) continue;
    const due = remindersDue(reminderSchedule(new Date(a.launched_at), new Date(a.proposed_end), a.reminder_days, a.reminder_days_before_close), now);
    if (due === 0) continue;
    const { data: invs, error: iErr } = await db
      .from("survey_invitations")
      .select("id, token, person_id, reminder_count, expires_at, people(full_name, email)")
      .eq("assessment_id", a.id)
      .in("status", ["sent", "opened", "started"])
      .lt("reminder_count", due);
    if (iErr) throw new Error(iErr.message);
    const org = await orgInfo(db, a.organization_id);
    for (const inv of invs ?? []) {
      if (!inv.people) continue;
      const { data: claimed } = await db
        .from("survey_invitations")
        .update({ reminder_count: due, last_reminded_at: now.toISOString() })
        .eq("id", inv.id)
        .eq("reminder_count", inv.reminder_count)
        .select("id")
        .maybeSingle();
      if (!claimed) continue;
      await sendEmail({
        template: "survey_reminder",
        to: inv.people.email,
        subject: `Reminder: ${org.name}'s AI survey closes ${formatSurveyDate(inv.expires_at)}`,
        associationId: org.association.id,
        organizationId: org.id,
        content: {
          heading: "A quick reminder",
          paragraphs: [
            `There's still time to share your view in ${org.name}'s AI Leadership Assessment. It takes about 10 minutes, and you can pick up where you left off.`,
            `The survey closes ${formatSurveyDate(inv.expires_at, true)}.`,
          ],
          button: { label: "Continue the survey", url: `${env.siteUrl}/s/${inv.token}` },
          footnote: "This link is personal to you — please don't forward it.",
          branding: org.association.branding,
        },
      });
      summary.remindersSent++;
    }
  }
}

async function closeDue(db: Db, now: Date, summary: SchedulerSummary) {
  const { data: closed, error } = await db
    .from("assessments")
    .update({ status: "closed", closed_at: now.toISOString() })
    .eq("status", "live")
    .lte("proposed_end", now.toISOString())
    .select("id, organization_id");
  if (error) throw new Error(error.message);
  for (const a of closed ?? []) {
    await logAudit({ actorUserId: null, action: "assessment.close", entity: "assessments", entityId: a.id, organizationId: a.organization_id });
    summary.closed.push(a.id);
    await onAssessmentClosed(a.id);
  }
}

/** When a survey closes, generate the draft report for our team to review (§12.5). */
export async function onAssessmentClosed(assessmentId: string) {
  await generateDraftReport(assessmentId);
}
