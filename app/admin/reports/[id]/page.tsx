import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ReportView } from "@/components/report/report-view";
import { requireSuperAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import { PAYMENT_STATUS_LABELS } from "@/lib/payments/labels";
import type { ReportContent } from "@/lib/report/types";
import { ReleaseControls, ReportTextForm } from "./report-controls";

export const metadata = { title: "Report review" };

const STATUS: Record<string, string> = { draft: "Draft", released: "Released", withdrawn: "Withdrawn" };

export default async function AdminReportPage({ params }: PageProps<"/admin/reports/[id]">) {
  await requireSuperAdmin();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data: r } = await supabase
    .from("reports")
    .select("*, organizations(id, name, payment_status), assessments(status)")
    .eq("id", id)
    .maybeSingle();
  if (!r || !r.organizations) notFound();
  const content = r.content as unknown as ReportContent;
  const paid = ["paid", "waived", "not_required"].includes(r.organizations.payment_status);
  const blockedReason = !paid
    ? `Release is blocked: payment is ${PAYMENT_STATUS_LABELS[r.organizations.payment_status].toLowerCase()}. Mark it paid or waived on the organization page first.`
    : r.assessments?.status !== "closed"
      ? "Release is blocked until the survey closes."
      : null;

  return (
    <>
      <Link href="/admin/reports" className="mb-4 inline-block text-sm font-semibold text-muted-foreground hover:text-foreground print:hidden">
        ← Reports
      </Link>
      <PageHeader
        eyebrow={content.associationName}
        title={`${r.organizations.name} — report`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary">{STATUS[r.status]}</Badge>
            Generated {formatDateTime(r.generated_at)} · methodology {r.methodology_version}
            {r.released_at && ` · released ${formatDateTime(r.released_at)}`}
          </span>
        }
        actions={
          <Link href={`/admin/organizations/${r.organization_id}`} className="text-sm font-semibold text-primary hover:underline">
            Organization
          </Link>
        }
      />
      <div className="grid gap-6 xl:grid-cols-[1fr_24rem]">
        <div className="grid content-start gap-6">
          <ReportView content={content} executiveSummary={r.executive_summary} recommendations={r.recommendations} showComments />
          {!r.show_comments && content.comments.length > 0 && (
            <p className="text-xs text-muted-foreground">Comments are shown here for review only; they are hidden from the organization unless you include them.</p>
          )}
        </div>
        <div className="grid content-start gap-6 print:hidden">
          <Card>
            <CardHeader>
              <CardTitle className="font-heading">Release</CardTitle>
            </CardHeader>
            <CardContent>
              <ReleaseControls reportId={r.id} assessmentId={r.assessment_id} status={r.status} blockedReason={blockedReason} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="font-heading">Consultant review</CardTitle>
            </CardHeader>
            <CardContent>
              <ReportTextForm reportId={r.id} summary={r.executive_summary} recommendations={r.recommendations} showComments={r.show_comments} />
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
