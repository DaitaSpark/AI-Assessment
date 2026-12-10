import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { requireSuperAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import type { ReportContent } from "@/lib/report/types";

export const metadata = { title: "Reports" };

export default async function ReportsPage() {
  await requireSuperAdmin();
  const supabase = await createClient();
  const { data } = await supabase
    .from("reports")
    .select("id, status, generated_at, released_at, content, organizations(name, payment_status, associations(name))")
    .order("status", { ascending: true })
    .order("generated_at", { ascending: false })
    .limit(500);

  return (
    <>
      <PageHeader title="Reports" description="Drafts are generated automatically when a survey closes. Review, add the summary and recommendations, then release." />
      {(data ?? []).length === 0 ? (
        <div className="grid place-items-center gap-2 rounded-2xl border border-dashed bg-white px-6 py-14 text-center">
          <p className="font-heading text-lg font-bold">No reports yet</p>
          <p className="text-sm text-muted-foreground">A draft appears here as soon as an organization&apos;s survey closes.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border bg-white">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Organization</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Responses</th>
                <th className="px-3 py-2">Generated</th>
                <th className="px-3 py-2">Released</th>
              </tr>
            </thead>
            <tbody>
              {(data ?? []).map((r) => {
                const c = r.content as unknown as ReportContent;
                return (
                  <tr key={r.id} className="border-b last:border-0 hover:bg-muted/30">
                    <td className="px-3 py-2">
                      <Link href={`/admin/reports/${r.id}`} className="font-semibold text-primary hover:underline">
                        {r.organizations?.name}
                      </Link>
                      <div className="text-xs text-muted-foreground">{r.organizations?.associations?.name}</div>
                    </td>
                    <td className="px-3 py-2">
                      <Badge variant={r.status === "released" ? "default" : "secondary"}>{r.status}</Badge>
                    </td>
                    <td className="px-3 py-2 tabular-nums">
                      {c.participation.completed} / {c.participation.invited} ({c.participation.responseRate}%)
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">{formatDateTime(r.generated_at)}</td>
                    <td className="px-3 py-2 text-muted-foreground">{r.released_at ? formatDateTime(r.released_at) : "—"}</td>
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
