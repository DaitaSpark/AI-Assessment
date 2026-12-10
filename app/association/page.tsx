import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { ComingSoon } from "@/components/coming-soon";
import { requireAssociationAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export default async function AssociationOverviewPage() {
  const { associationMemberships } = await requireAssociationAdmin();
  const association = associationMemberships[0]?.association;
  const supabase = await createClient();
  const { count } = await supabase
    .from("organizations")
    .select("id", { count: "exact", head: true })
    .eq("association_id", association?.id ?? "");

  return (
    <>
      <PageHeader
        eyebrow="Association portal"
        title={association?.name ?? "Association"}
        description="Enrollment across your members and anonymized aggregate results. Individual organizations' reports are never shown here."
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Enrolled organizations" value={count ?? 0} />
      </div>
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <ComingSoon title="Sign-up verification help" phase="Phase 3" />
        <ComingSoon title="Aggregate results" phase="Phase 7" />
      </div>
    </>
  );
}
