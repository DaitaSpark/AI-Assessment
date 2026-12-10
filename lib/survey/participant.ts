import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseBranding } from "@/lib/associations/branding";
import { cleanAnswers, INSTRUMENT_VERSION, missingRequired, type Answers } from "./instrument";
import { isWellFormedToken, respondentKey } from "./tokens";

export type SurveyState = "invalid" | "not_open" | "open" | "closed" | "completed" | "opted_out";

export type SurveySession = {
  state: SurveyState;
  orgName?: string;
  associationName?: string;
  brandColor?: string;
  logoUrl?: string | null;
  opensAt?: string | null;
  closesAt?: string | null;
  answers?: Answers;
  firstName?: string;
};

type Invitation = {
  id: string;
  assessment_id: string;
  organization_id: string;
  person_id: string | null;
  status: string;
  expires_at: string;
  opened_at: string | null;
  started_at: string | null;
};

async function findInvitation(token: string) {
  if (!isWellFormedToken(token)) return null;
  const db = createAdminClient();
  const { data } = await db
    .from("survey_invitations")
    .select(
      "id, assessment_id, organization_id, person_id, status, expires_at, opened_at, started_at, assessments(status, proposed_start, proposed_end), organizations(name, associations(name, branding)), people(full_name)",
    )
    .eq("token", token)
    .maybeSingle();
  return data;
}

function stateOf(inv: NonNullable<Awaited<ReturnType<typeof findInvitation>>>, now = new Date()): SurveyState {
  if (inv.status === "completed") return "completed";
  if (inv.status === "opted_out") return "opted_out";
  const a = inv.assessments;
  if (!a) return "invalid";
  if (a.status === "scheduled" || a.status === "planning") return "not_open";
  if (a.status !== "live" || new Date(inv.expires_at) <= now) return "closed";
  return "open";
}

/** Load the participant's survey. Records the first open. */
export async function openSurvey(token: string): Promise<SurveySession> {
  const inv = await findInvitation(token);
  if (!inv) return { state: "invalid" };
  const state = stateOf(inv);
  const branding = parseBranding(inv.organizations?.associations?.branding);
  const base: SurveySession = {
    state,
    orgName: inv.organizations?.name,
    associationName: inv.organizations?.associations?.name,
    brandColor: branding.primaryColor,
    logoUrl: branding.logoUrl,
    opensAt: inv.assessments?.proposed_start,
    closesAt: inv.assessments?.proposed_end,
    firstName: inv.people?.full_name.split(" ")[0],
  };
  if (state !== "open") return base;

  const db = createAdminClient();
  if (!inv.opened_at) {
    await db.from("survey_invitations").update({ opened_at: new Date().toISOString(), status: inv.status === "sent" ? "opened" : inv.status }).eq("id", inv.id);
    if (inv.person_id) await db.from("people").update({ status: "opened" }).eq("id", inv.person_id).in("status", ["not_invited", "invited"]);
  }
  const { data: draft } = await db
    .from("survey_responses")
    .select("answers")
    .eq("assessment_id", inv.assessment_id)
    .eq("respondent_key", respondentKey(token))
    .maybeSingle();
  return { ...base, answers: cleanAnswers(draft?.answers) };
}

async function requireOpen(token: string): Promise<Invitation> {
  const inv = await findInvitation(token);
  if (!inv) throw new SurveyError("invalid");
  const state = stateOf(inv);
  if (state !== "open") throw new SurveyError(state);
  return inv;
}

export class SurveyError extends Error {
  constructor(public state: SurveyState) {
    super(`survey is ${state}`);
  }
}

/** Save answers so far (drafts let people resume). Identity is never written to the response row. */
export async function saveSurveyAnswers(token: string, partial: unknown): Promise<void> {
  const inv = await requireOpen(token);
  const db = createAdminClient();
  const key = respondentKey(token);
  const { data: existing } = await db
    .from("survey_responses")
    .select("id, answers, completed_at")
    .eq("assessment_id", inv.assessment_id)
    .eq("respondent_key", key)
    .maybeSingle();
  if (existing?.completed_at) throw new SurveyError("completed");
  const answers = cleanAnswers({ ...((existing?.answers as object) ?? {}), ...((partial as object) ?? {}) });

  if (existing) {
    await db.from("survey_responses").update({ answers }).eq("id", existing.id);
  } else {
    const { error } = await db.from("survey_responses").insert({
      assessment_id: inv.assessment_id,
      organization_id: inv.organization_id,
      respondent_key: key,
      instrument_version: INSTRUMENT_VERSION,
      answers,
    });
    if (error && error.code !== "23505") throw new Error(error.message);
    if (error) await db.from("survey_responses").update({ answers }).eq("assessment_id", inv.assessment_id).eq("respondent_key", key);
  }
  if (!inv.started_at) {
    await db.from("survey_invitations").update({ started_at: new Date().toISOString(), status: "started" }).eq("id", inv.id).in("status", ["sent", "opened"]);
    if (inv.person_id) await db.from("people").update({ status: "started" }).eq("id", inv.person_id).in("status", ["not_invited", "invited", "opened"]);
  }
}

/** Final submit. Copies grouping tags (not identity) onto the response for breakdowns. */
export async function submitSurvey(token: string, partial: unknown): Promise<{ ok: true } | { ok: false; missing: string[] }> {
  const inv = await requireOpen(token);
  await saveSurveyAnswers(token, partial);
  const db = createAdminClient();
  const key = respondentKey(token);
  const { data: resp } = await db
    .from("survey_responses")
    .select("id, answers")
    .eq("assessment_id", inv.assessment_id)
    .eq("respondent_key", key)
    .single();
  const answers = cleanAnswers(resp?.answers);
  const missing = missingRequired(answers);
  if (missing.length) return { ok: false, missing };

  const { data: person } = inv.person_id
    ? await db.from("people").select("role_level, is_field, location").eq("id", inv.person_id).maybeSingle()
    : { data: null };
  const now = new Date().toISOString();
  await db
    .from("survey_responses")
    .update({
      answers,
      completed_at: now,
      role_level: person?.role_level ?? null,
      is_field: person?.is_field ?? null,
      location: person?.location?.trim() || null,
    })
    .eq("id", resp!.id);
  await db.from("survey_invitations").update({ status: "completed", completed_at: now }).eq("id", inv.id);
  if (inv.person_id) await db.from("people").update({ status: "completed" }).eq("id", inv.person_id);
  return { ok: true };
}

/** Participant declines. Any draft answers are deleted. */
export async function optOutOfSurvey(token: string): Promise<void> {
  const inv = await requireOpen(token);
  const db = createAdminClient();
  await db.from("survey_responses").delete().eq("assessment_id", inv.assessment_id).eq("respondent_key", respondentKey(token)).is("completed_at", null);
  await db.from("survey_invitations").update({ status: "opted_out" }).eq("id", inv.id);
  if (inv.person_id) await db.from("people").update({ status: "opted_out" }).eq("id", inv.person_id);
}
