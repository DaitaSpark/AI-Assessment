import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { CoverageWidget } from "@/components/org/coverage-widget";
import { ApprovalBadge, AssessmentStatusBadge } from "@/components/org/assessment-status";
import { getOrgContext } from "@/lib/org/context";
import { getOpenAssessment, getLatestAssessment, getRoster } from "@/lib/org/queries";
import { computeCoverage } from "@/lib/roster/coverage";
import { formatSurveyDate } from "@/lib/dates";
import { ROLE_LABELS } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Overview" };

type Step = { label: string; done: boolean; detail: string; href?: string };

export default async function OrgOverviewPage() {
  const ctx = await getOrgContext();
  const assessment = (await getOpenAssessment(ctx.org.id)) ?? (await getLatestAssessment(ctx.org.id));
  const roster = ctx.isAdmin ? await getRoster(ctx.org.id) : [];
  const settings = ctx.association?.settings ?? { minParticipants: 10, minFieldShare: 0.3 };
  const coverage = computeCoverage(roster, settings);
  const viewers = roster.filter((p) => p.can_view_report).length;
  const supabase = await createClient();
  const { count: released } = await supabase
    .from("reports")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", ctx.org.id)
    .eq("status", "released");

  const approved = assessment?.approval_status === "approved";
  const steps: Step[] = [
    {
      label: "Build your roster",
      done: coverage.participants >= settings.minParticipants && coverage.warnings.every((w) => w.code !== "thin_field"),
      detail: `${coverage.participants} participants added`,
      href: "/org/roster",
    },
    {
      label: "Choose who can view the final report",
      done: viewers > 0,
      detail: `${viewers} report ${viewers === 1 ? "viewer" : "viewers"}`,
      href: "/org/roster",
    },
    {
      label: "Propose survey dates",
      done: !!assessment && assessment.approval_status !== "draft" && assessment.approval_status !== "changes_requested",
      detail: assessment?.proposed_start
        ? `${formatSurveyDate(assessment.proposed_start)} – ${formatSurveyDate(assessment.proposed_end)}`
        : "Not proposed yet",
      href: "/org/schedule",
    },
    {
      label: "Our team approves the launch",
      done: approved,
      detail: assessment?.approval_status === "changes_requested" ? "Changes requested — see Schedule" : approved ? "Approved" : "Waiting",
      href: "/org/schedule",
    },
    { label: "Survey runs", done: assessment?.status === "closed", detail: "Invitations go out automatically on the start date" },
    { label: "Report released", done: (released ?? 0) > 0, detail: (released ?? 0) > 0 ? "Ready to read" : "Visible here once released", href: (released ?? 0) > 0 ? "/org/report" : undefined },
  ];
  const next = steps.find((s) => !s.done);
  const roles = ctx.roles.map((r) => ROLE_LABELS[r]).join(", ");

  return (
    <>
      <PageHeader
        eyebrow={ctx.association ? `${ctx.association.name} · AI Leadership Assessment` : "AI Leadership Assessment"}
        title={ctx.org.name}
        description={`Your access: ${roles}`}
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="grid content-start gap-6">
          {ctx.isAdmin && next && (
            <Card className="border-primary/30 bg-primary/5">
              <CardContent className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-primary">Next step</p>
                  <p className="font-heading text-xl font-bold">{next.label}</p>
                  <p className="text-sm text-muted-foreground">{next.detail}</p>
                </div>
                {next.href && (
                  <Link href={next.href} className={buttonVariants({ size: "lg" })}>
                    Continue
                  </Link>
                )}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="font-heading text-lg">Status</CardTitle>
            </CardHeader>
            <CardContent>
              <ol className="grid gap-3">
                {steps.map((s, i) => (
                  <li key={s.label} className="flex items-start gap-3">
                    <span
                      className={`grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold ${
                        s.done ? "bg-emerald-500 text-white" : s === next ? "bg-primary text-white" : "bg-muted text-muted-foreground"
                      }`}
                      aria-hidden
                    >
                      {s.done ? "✓" : i + 1}
                    </span>
                    <div className="grid">
                      <span className="font-medium">
                        {s.label}
                        <span className="sr-only">{s.done ? " (done)" : " (to do)"}</span>
                      </span>
                      {(ctx.isAdmin || i >= 2) && <span className="text-sm text-muted-foreground">{s.detail}</span>}
                    </div>
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>
        </div>

        <div className="grid content-start gap-6">
          <Card>
            <CardHeader>
              <CardTitle className="font-heading text-lg">Key dates</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-2 text-sm">
              {assessment ? (
                <>
                  <div className="flex flex-wrap gap-2">
                    <ApprovalBadge value={assessment.approval_status} />
                    <AssessmentStatusBadge value={assessment.status} />
                  </div>
                  <p>
                    <span className="text-muted-foreground">Opens:</span> {formatSurveyDate(assessment.proposed_start, true)}
                  </p>
                  <p>
                    <span className="text-muted-foreground">Closes:</span> {formatSurveyDate(assessment.proposed_end, true)}
                  </p>
                </>
              ) : (
                <p className="text-muted-foreground">No survey dates yet.</p>
              )}
            </CardContent>
          </Card>
          {ctx.isAdmin && <CoverageWidget coverage={coverage} compact />}
        </div>
      </div>
    </>
  );
}
