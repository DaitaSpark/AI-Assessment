import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { requireAssociationAdmin } from "@/lib/auth/session";
import { getAssociationStats } from "@/lib/aggregates/queries";
import { createClient } from "@/lib/supabase/server";

export default async function AssociationOverviewPage() {
  const { associationMemberships } = await requireAssociationAdmin();
  const association = associationMemberships[0]?.association;
  const stats = association ? await getAssociationStats(association.id) : null;
  const supabase = await createClient();
  const { count: pending } = await supabase
    .from("signups")
    .select("id", { count: "exact", head: true })
    .eq("association_id", association?.id ?? "")
    .eq("review_status", "pending_review");
  const k = stats?.min_org_group_size ?? 5;

  return (
    <>
      <PageHeader
        eyebrow="Association portal"
        title={association?.name ?? "Association"}
        description="Enrollment across your members and anonymized aggregate results. Individual organizations' reports are never shown here."
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Enrolled organizations" value={stats?.enrolled ?? 0} hint={`${stats?.awaiting_payment ?? 0} awaiting payment`} />
        <StatCard label="Sign-ups to verify" value={pending ?? 0} href="/association/signups" />
        <StatCard label="Surveys open or scheduled" value={(stats?.surveys_live ?? 0) + (stats?.surveys_scheduled ?? 0)} hint={`${stats?.surveys_live ?? 0} open now`} />
        <StatCard label="Reports delivered" value={stats?.reports_released ?? 0} hint={`${stats?.surveys_closed ?? 0} surveys completed`} href="/association/results" />
      </div>
      <p className="mt-6 text-sm text-muted-foreground">
        Aggregate results unlock once {k} member organizations have received their reports.{" "}
        <Link href="/association/results" className="font-semibold text-primary hover:underline">
          View results
        </Link>
      </p>
    </>
  );
}
