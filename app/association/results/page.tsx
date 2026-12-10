import { PageHeader } from "@/components/page-header";
import { AggregateView } from "@/components/report/aggregate-view";
import { requireAssociationAdmin } from "@/lib/auth/session";
import { getAggregate, getAssociationStats } from "@/lib/aggregates/queries";

export const metadata = { title: "Results" };

export default async function AssociationResultsPage() {
  const { associationMemberships } = await requireAssociationAdmin();
  const association = associationMemberships[0].association!;
  const [aggregate, stats] = await Promise.all([getAggregate(association.id), getAssociationStats(association.id)]);
  const k = stats?.min_org_group_size ?? 5;
  const released = stats?.reports_released ?? 0;

  return (
    <>
      <PageHeader
        title="Aggregate results"
        description={`Anonymized results across ${association.name} member organizations. Individual organizations' results are never shown.`}
      />
      {aggregate ? (
        <AggregateView content={aggregate.content} />
      ) : (
        <div className="grid place-items-center gap-3 rounded-2xl border border-dashed bg-white px-6 py-14 text-center">
          <p className="font-heading text-lg font-bold">Not enough organizations yet</p>
          <p className="max-w-md text-sm text-muted-foreground">
            To protect each member&apos;s confidentiality, results appear once at least {k} organizations have completed their assessment and
            received their report. So far: {Math.min(released, k)} of {k}.
          </p>
          <div className="h-2 w-64 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Organizations with results" aria-valuemin={0} aria-valuemax={k} aria-valuenow={Math.min(released, k)}>
            <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, (released / k) * 100)}%` }} />
          </div>
        </div>
      )}
    </>
  );
}
