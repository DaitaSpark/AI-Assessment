import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CoverageWidget } from "@/components/org/coverage-widget";
import { ApprovalBadge, AssessmentStatusBadge } from "@/components/org/assessment-status";
import { requireSuperAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { parseSettings } from "@/lib/associations/branding";
import { computeCoverage } from "@/lib/roster/coverage";
import { AUTO_APPROVAL_ENABLED, type RuleResult } from "@/lib/launch/rules";
import { formatSurveyDate } from "@/lib/dates";
import { formatDateTime } from "@/lib/format";
import { ReviewForm } from "./review-form";
import { SurveyControls } from "./survey-controls";
import { ProgressDashboard } from "@/components/org/progress-dashboard";
import { getProgress } from "@/lib/survey/progress";

export const metadata = { title: "Launch review" };

export default async function LaunchReviewPage({ params }: PageProps<"/admin/launches/[id]">) {
  await requireSuperAdmin();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data: a } = await supabase
    .from("assessments")
    .select("*, organizations(id, name, associations(id, name, settings))")
    .eq("id", id)
    .maybeSingle();
  if (!a || !a.organizations) notFound();

  const { data: people } = await supabase
    .from("people")
    .select("role_level, location, is_field, is_participant")
    .eq("organization_id", a.organization_id);
  const coverage = computeCoverage(people ?? [], parseSettings(a.organizations.associations?.settings));
  const rc = a.rule_check as RuleResult | null;
  const { data: report } = await supabase.from("reports").select("id, status").eq("assessment_id", a.id).maybeSingle();
  const ids = [a.submitted_by, a.reviewed_by].filter(Boolean) as string[];
  const { data: profiles } = ids.length ? await supabase.from("profiles").select("id, email").in("id", ids) : { data: [] };
  const email = (uid: string | null) => profiles?.find((p) => p.id === uid)?.email ?? "—";

  return (
    <>
      <Link href="/admin/launches" className="mb-4 inline-block text-sm font-semibold text-muted-foreground hover:text-foreground">
        ← Launches
      </Link>
      <PageHeader
        eyebrow={a.organizations.associations?.name}
        title={a.organizations.name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <ApprovalBadge value={a.approval_status} />
            <AssessmentStatusBadge value={a.status} />
          </span>
        }
        actions={
          <Link href={`/admin/organizations/${a.organization_id}`} className="text-sm font-semibold text-primary hover:underline">
            Organization details
          </Link>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="grid content-start gap-6">
          <Card>
            <CardHeader>
              <CardTitle className="font-heading">Proposed window</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-1 text-sm">
              <p className="text-base font-medium">
                {formatSurveyDate(a.proposed_start, true)} → {formatSurveyDate(a.proposed_end, true)}
              </p>
              <p className="text-muted-foreground">
                Submitted {formatDateTime(a.submitted_at)} by {email(a.submitted_by)}
              </p>
              {a.reviewed_at && (
                <p className="text-muted-foreground">
                  Reviewed {formatDateTime(a.reviewed_at)} by {email(a.reviewed_by)}
                  {a.review_notes ? ` — “${a.review_notes}”` : ""}
                </p>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="font-heading">Auto-approval rules</CardTitle>
              <p className="text-sm text-muted-foreground">
                {AUTO_APPROVAL_ENABLED ? "Auto-approval is on." : "Auto-approval is off (PROVISIONAL §12.10) — shown for reference."}
              </p>
            </CardHeader>
            <CardContent>
              {rc ? (
                <ul className="grid gap-2 text-sm">
                  {rc.checks.map((c) => (
                    <li key={c.rule} className={`flex justify-between gap-2 rounded-xl px-3 py-2 ${c.passed ? "bg-emerald-50 text-emerald-900" : "bg-amber-50 text-amber-900"}`}>
                      <span>
                        {c.passed ? "✓" : "⚠"} {c.label}
                      </span>
                      <span className="tabular-nums">{c.detail}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">Not evaluated.</p>
              )}
            </CardContent>
          </Card>
          {(a.status === "scheduled" || a.status === "live" || a.status === "closed") && (
            <Card>
              <CardHeader>
                <CardTitle className="font-heading">Survey</CardTitle>
                {a.launched_at && (
                  <p className="text-sm text-muted-foreground">
                    Opened {formatDateTime(a.launched_at)}
                    {a.closed_at ? ` · closed ${formatDateTime(a.closed_at)}` : ""}
                  </p>
                )}
              </CardHeader>
              <CardContent className="grid gap-6">
                {a.status !== "closed" && <SurveyControls assessmentId={a.id} status={a.status} />}
                {report && (
                  <Link href={`/admin/reports/${report.id}`} className="font-semibold text-primary hover:underline">
                    {report.status === "released" ? "View released report" : "Review draft report"} →
                  </Link>
                )}
                {a.status !== "scheduled" && (
                  <ProgressDashboard progress={await getProgress(a.id)} k={parseSettings(a.organizations.associations?.settings).minRespondentGroupSize} />
                )}
              </CardContent>
            </Card>
          )}
          {a.approval_status === "pending_review" && (
            <Card>
              <CardHeader>
                <CardTitle className="font-heading">Decision</CardTitle>
              </CardHeader>
              <CardContent>
                <ReviewForm assessmentId={a.id} />
              </CardContent>
            </Card>
          )}
        </div>
        <CoverageWidget coverage={coverage} />
      </div>
    </>
  );
}
