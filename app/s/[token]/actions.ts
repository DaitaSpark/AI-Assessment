"use server";

import { optOutOfSurvey, saveSurveyAnswers, submitSurvey, SurveyError, type SurveyState } from "@/lib/survey/participant";

export type SurveyActionResult = { ok: true } | { ok: false; state?: SurveyState; missing?: string[]; error?: string };

async function guard(fn: () => Promise<SurveyActionResult>): Promise<SurveyActionResult> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof SurveyError) return { ok: false, state: e.state };
    console.error("[survey] action failed", e);
    return { ok: false, error: "We couldn't save that just now. Please check your connection and try again." };
  }
}

export async function saveAnswersAction(token: string, answers: Record<string, unknown>): Promise<SurveyActionResult> {
  return guard(async () => {
    await saveSurveyAnswers(String(token), answers);
    return { ok: true };
  });
}

export async function submitSurveyAction(token: string, answers: Record<string, unknown>): Promise<SurveyActionResult> {
  return guard(async () => {
    const r = await submitSurvey(String(token), answers);
    return r.ok ? { ok: true } : { ok: false, missing: r.missing };
  });
}

export async function optOutAction(token: string): Promise<SurveyActionResult> {
  return guard(async () => {
    await optOutOfSurvey(String(token));
    return { ok: true };
  });
}
