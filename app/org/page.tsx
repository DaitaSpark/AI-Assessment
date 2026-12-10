import { PageHeader } from "@/components/page-header";
import { ComingSoon } from "@/components/coming-soon";
import { requireOrgAccess } from "@/lib/auth/session";
import { ROLE_LABELS } from "@/lib/format";

export default async function OrgOverviewPage() {
  const { orgMemberships } = await requireOrgAccess();
  const current = orgMemberships[0];
  const roles = orgMemberships
    .filter((m) => m.organizationId === current.organizationId)
    .map((m) => ROLE_LABELS[m.role]);

  return (
    <>
      <PageHeader
        eyebrow="Organization portal"
        title={current.organization?.name ?? "Your organization"}
        description={`Your access: ${roles.join(", ")}`}
      />
      <div className="grid gap-4 md:grid-cols-2">
        <ComingSoon title="Status & next steps" phase="Phase 4" />
        <ComingSoon title="Report" phase="Phase 6" />
      </div>
    </>
  );
}
