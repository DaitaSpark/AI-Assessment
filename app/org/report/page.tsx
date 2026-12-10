import { PageHeader } from "@/components/page-header";
import { ReportView } from "@/components/report/report-view";
import { PrintButton } from "@/components/report/print-button";
import { getOrgContext } from "@/lib/org/context";
import { createClient } from "@/lib/supabase/server";
import { formatSurveyDate } from "@/lib/dates";
import type { ReportContent } from "@/lib/report/types";

export const metadata = { title: "Report" };

export default async function ReportPage() {
  const ctx = await getOrgContext();
  const supabase = await createClient();
  // RLS only returns released reports to org admins and report viewers.
  const { data: report } = await supabase
    .from("reports")
    .select("id, content, executive_summary, recommendations, show_comments, released_at")
    .eq("organization_id", ctx.org.id)
    .eq("status", "released")
    .order("released_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!report) {
    return (
      <>
        <PageHeader title="Report" description="Your assessment report appears here once it's released." />
        <div className="grid place-items-center gap-2 rounded-2xl border border-dashed bg-white px-6 py-14 text-center">
          <p className="font-heading text-lg font-bold">Not released yet</p>
          <p className="max-w-md text-sm text-muted-foreground">
            After your survey closes, our team reviews the results and prepares your report. We&apos;ll email you as soon as it&apos;s ready.
          </p>
        </div>
      </>
    );
  }

  const content = report.content as unknown as ReportContent;
  return (
    <>
      <PageHeader
        eyebrow={`${content.associationName} · AI Leadership Assessment`}
        title={`${ctx.org.name} — assessment report`}
        description={`Released ${formatSurveyDate(report.released_at)}. Confidential to ${ctx.org.name}.`}
        actions={<PrintButton />}
      />
      <ReportView content={content} executiveSummary={report.executive_summary} recommendations={report.recommendations} showComments={report.show_comments} />
    </>
  );
}
