import { AggregateView } from "@/components/report/aggregate-view";
import { getAggregate, getAssociationStats } from "@/lib/aggregates/queries";
import { RecomputeForm } from "./recompute-form";

export default async function AdminAggregatePage({ params }: PageProps<"/admin/associations/[id]/results">) {
  const { id } = await params;
  const [aggregate, stats] = await Promise.all([getAggregate(id), getAssociationStats(id)]);
  const k = stats?.min_org_group_size ?? 5;
  const visible = aggregate && aggregate.org_count >= k;

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-4">
        <p className="text-sm">
          {aggregate ? (
            <>
              Built from <strong>{aggregate.org_count}</strong> organizations with released reports.{" "}
              {visible ? (
                <span className="text-emerald-700">Visible to association admins.</span>
              ) : (
                <span className="text-amber-700">Hidden from association admins until {k} organizations are included.</span>
              )}
            </>
          ) : (
            "Not computed yet — it updates automatically whenever a report is released or withdrawn."
          )}
        </p>
        <RecomputeForm associationId={id} />
      </div>
      {aggregate && aggregate.org_count > 0 && <AggregateView content={aggregate.content} />}
    </div>
  );
}
