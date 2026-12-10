import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import { requireServerEnv } from "@/lib/env";

/** Unguessable single-participant survey token (256 bits, URL-safe). */
export function generateSurveyToken(): string {
  return randomBytes(32).toString("base64url");
}

export function isWellFormedToken(token: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(token);
}

/**
 * The key that links a response to its token without storing either the token
 * or the person. HMAC with a server secret, so even with read access to the
 * responses table you can't recompute it from a token without the secret.
 * (Rotating SURVEY_KEY_SECRET mid-survey would orphan in-progress drafts.)
 */
export function respondentKey(token: string): string {
  const secret = process.env.SURVEY_KEY_SECRET || requireServerEnv("CRON_SECRET");
  return createHmac("sha256", secret).update(`respondent:${token}`).digest("hex");
}
