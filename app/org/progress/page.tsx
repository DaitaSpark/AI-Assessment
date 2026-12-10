import { PageHeader } from "@/components/page-header";
import { ProgressDashboard } from "@/components/org/progress-dashboard";
import { AssessmentStatusBadge } from "@/components/org/assessment-status";
import { getOrgContext } from "@/lib/org/context";
import { getLatestAssessment } from "@/lib/org/queries";
import { getProgress } from "@/lib/survey/progress";
import { formatSurveyDate } from "@/lib/dates";

export const metadata = { title: "Progress" };

export default async function ProgressPage() {
  const ctx = await getOrgContext();
  const assessment = await getLatestAssessment(ctx.org.id);
  const started = assessment && (assessment.status === "live" || assessment.status === "closed");
  const k = ctx.association?.settings.minRespondentGroupSize ?? 5;

  return (
    <>
      <PageHeader
        title="Progress"
        description={
          started ? (
            <span className="flex flex-wrap items-center gap-2">
              <AssessmentStatusBadge value={assessment.status} />
              {formatSurveyDate(assessment.proposed_start)} – {formatSurveyDate(assessment.proposed_end)}
            </span>
          ) : (
            "Response rates appear here once the survey opens."
          )
        }
      />
      {started ? (
        <ProgressDashboard progress={await getProgress(assessment.id)} k={k} />
      ) : (
        <p className="rounded-2xl border border-dashed bg-white px-6 py-10 text-center text-muted-foreground">
          {assessment?.status === "scheduled"
            ? `The survey opens ${formatSurveyDate(assessment.proposed_start, true)}. Invitations go out automatically.`
            : "Once your survey dates are approved and the survey opens, you'll see live response rates here."}
        </p>
      )}
    </>
  );
}
