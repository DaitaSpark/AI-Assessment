import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ApprovalBadge, AssessmentStatusBadge } from "@/components/org/assessment-status";
import { requireOrgAdmin } from "@/lib/org/context";
import { getOpenAssessment, getRoster } from "@/lib/org/queries";
import { computeCoverage } from "@/lib/roster/coverage";
import { defaultWindowInputs, formatSurveyDate, toZonedDateInput } from "@/lib/dates";
import { WindowForm } from "./window-form";

export const metadata = { title: "Schedule" };

export default async function SchedulePage() {
  const ctx = await requireOrgAdmin();
  const [assessment, roster] = await Promise.all([getOpenAssessment(ctx.org.id), getRoster(ctx.org.id)]);
  const coverage = computeCoverage(roster, ctx.association?.settings ?? { minParticipants: 10, minFieldShare: 0.3 });
  const defaults = defaultWindowInputs();
  const canPropose =
    !assessment || assessment.status === "planning" || (assessment.status === "scheduled" && new Date(assessment.proposed_start!).getTime() > defaults.now);

  return (
    <>
      <PageHeader title="Schedule" description="Choose when the survey opens and closes. Our team confirms the dates before anything is sent." />
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="grid content-start gap-6">
          {assessment && (
            <Card>
              <CardHeader>
                <CardTitle className="font-heading text-lg">Current dates</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-3 text-sm">
                <div className="flex flex-wrap gap-2">
                  <ApprovalBadge value={assessment.approval_status} />
                  <AssessmentStatusBadge value={assessment.status} />
                </div>
                <p>
                  {formatSurveyDate(assessment.proposed_start, true)} → {formatSurveyDate(assessment.proposed_end, true)}
                </p>
                {assessment.approval_status === "pending_review" && (
                  <p className="text-muted-foreground">Sent for approval {formatSurveyDate(assessment.submitted_at)}. We&apos;ll email you once it&apos;s confirmed.</p>
                )}
                {assessment.approval_status === "changes_requested" && assessment.review_notes && (
                  <div role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-red-900">
                    <p className="font-semibold">Our team asked for a change:</p>
                    <p>{assessment.review_notes}</p>
                  </div>
                )}
                {assessment.approval_status === "approved" && (
                  <p className="rounded-xl bg-emerald-50 px-3 py-2 text-emerald-900">
                    ✓ Approved. Invitations go out automatically when the survey opens.
                    {assessment.review_notes ? ` Note from our team: ${assessment.review_notes}` : ""}
                  </p>
                )}
              </CardContent>
            </Card>
          )}

          {canPropose ? (
            <Card>
              <CardHeader>
                <CardTitle className="font-heading text-lg">{assessment ? "Change dates" : "Propose survey dates"}</CardTitle>
              </CardHeader>
              <CardContent>
                {assessment?.approval_status === "approved" && (
                  <p className="mb-4 text-sm text-muted-foreground">Changing approved dates sends them back for approval.</p>
                )}
                <WindowForm
                  start={toZonedDateInput(assessment?.proposed_start) || defaults.start}
                  end={toZonedDateInput(assessment?.proposed_end) || defaults.end}
                  minDate={defaults.minDate}
                  resubmit={!!assessment}
                />
              </CardContent>
            </Card>
          ) : (
            <p className="text-sm text-muted-foreground">The survey has started, so the dates can no longer be changed here. Contact us if you need to extend it.</p>
          )}
        </div>
        <Card className="content-start">
          <CardHeader>
            <CardTitle className="font-heading text-lg">Before you send</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 text-sm">
            <p>
              {coverage.participants} participants · {Math.round(coverage.fieldShare * 100)}% field
            </p>
            {coverage.warnings.length > 0 ? (
              <ul className="grid gap-2">
                {coverage.warnings.map((w) => (
                  <li key={w.code} className="rounded-xl bg-amber-50 px-3 py-2 text-amber-900">
                    ⚠ {w.message}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-emerald-800">✓ Your roster looks well balanced.</p>
            )}
            <Link href="/org/roster" className="font-semibold text-primary underline-offset-4 hover:underline">
              Review roster
            </Link>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
