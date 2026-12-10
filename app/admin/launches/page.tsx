import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { ApprovalBadge, AssessmentStatusBadge } from "@/components/org/assessment-status";
import { createClient } from "@/lib/supabase/server";
import { requireSuperAdmin } from "@/lib/auth/session";
import { formatSurveyDate } from "@/lib/dates";
import { formatDateTime } from "@/lib/format";
import { AUTO_APPROVAL_ENABLED } from "@/lib/launch/rules";

export const metadata = { title: "Launches" };

export default async function LaunchesPage({ searchParams }: PageProps<"/admin/launches">) {
  await requireSuperAdmin();
  const { view } = await searchParams;
  const all = view === "all";
  const supabase = await createClient();
  let q = supabase
    .from("assessments")
    .select("id, approval_status, status, proposed_start, proposed_end, submitted_at, rule_check, organizations(id, name, associations(name))")
    .order("submitted_at", { ascending: true, nullsFirst: false })
    .limit(200);
  if (!all) q = q.eq("approval_status", "pending_review");
  const { data } = await q;

  return (
    <>
      <PageHeader
        title="Launch approvals"
        description={`Survey windows proposed by point people. Auto-approval rules are ${AUTO_APPROVAL_ENABLED ? "ON" : "OFF — every launch is reviewed here"}.`}
      />
      <nav aria-label="Section" className="mb-6 flex gap-1 border-b">
        {[
          { href: "/admin/launches", label: "Needs review", active: !all },
          { href: "/admin/launches?view=all", label: "All", active: all },
        ].map((t) => (
          <Link
            key={t.href}
            href={t.href}
            aria-current={t.active ? "page" : undefined}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-semibold ${t.active ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      {(data ?? []).length === 0 ? (
        <div className="grid place-items-center gap-2 rounded-2xl border border-dashed bg-white px-6 py-14 text-center">
          <p className="font-heading text-lg font-bold">Nothing to review</p>
          <p className="text-sm text-muted-foreground">New survey windows appear here when a point person proposes dates.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border bg-white">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Organization</th>
                <th className="px-3 py-2">Window</th>
                <th className="px-3 py-2">Rules</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Submitted</th>
              </tr>
            </thead>
            <tbody>
              {(data ?? []).map((a) => {
                const rc = a.rule_check as { passed?: boolean } | null;
                return (
                  <tr key={a.id} className="border-b last:border-0 hover:bg-muted/30">
                    <td className="px-3 py-2">
                      <Link href={`/admin/launches/${a.id}`} className="font-semibold text-primary hover:underline">
                        {a.organizations?.name}
                      </Link>
                      <div className="text-xs text-muted-foreground">{a.organizations?.associations?.name}</div>
                    </td>
                    <td className="px-3 py-2">
                      {formatSurveyDate(a.proposed_start)} – {formatSurveyDate(a.proposed_end)}
                    </td>
                    <td className="px-3 py-2">{rc ? (rc.passed ? "✓ All passed" : "⚠ Some failed") : "—"}</td>
                    <td className="px-3 py-2">
                      <span className="flex flex-wrap gap-1">
                        <ApprovalBadge value={a.approval_status} />
                        <AssessmentStatusBadge value={a.status} />
                      </span>
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">{formatDateTime(a.submitted_at)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
