import { timingSafeEqual } from "node:crypto";
import { runSurveyScheduler } from "@/lib/survey/engine";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(header);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Survey scheduler tick (launch → invite → remind → close). Vercel Cron calls
 * this with `Authorization: Bearer $CRON_SECRET` (see vercel.json).
 */
export async function GET(request: Request) {
  if (!authorized(request)) return new Response("Unauthorized", { status: 401 });
  const summary = await runSurveyScheduler();
  return Response.json({
    launched: summary.launched.length,
    invitationsSent: summary.invitationsSent,
    remindersSent: summary.remindersSent,
    closed: summary.closed.length,
    errors: summary.errors,
  });
}
