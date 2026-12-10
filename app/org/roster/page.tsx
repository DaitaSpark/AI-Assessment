import { PageHeader } from "@/components/page-header";
import { CoverageWidget } from "@/components/org/coverage-widget";
import { requireOrgAdmin } from "@/lib/org/context";
import { getOpenAssessment, getRoster } from "@/lib/org/queries";
import { computeCoverage } from "@/lib/roster/coverage";
import { RosterTable } from "./roster-table";

export const metadata = { title: "Roster" };

export default async function RosterPage() {
  const ctx = await requireOrgAdmin();
  const [people, assessment] = await Promise.all([getRoster(ctx.org.id), getOpenAssessment(ctx.org.id)]);
  const coverage = computeCoverage(people, ctx.association?.settings ?? { minParticipants: 10, minFieldShare: 0.3 });
  // Once the survey is live the roster is frozen (invitations are tied to it).
  const locked = assessment?.status === "live";
  const viewers = people.filter((p) => p.can_view_report).length;

  return (
    <>
      <PageHeader
        title="Roster"
        description={`The people you'd like to survey, and who can see the final report. ${people.length} on the roster · ${viewers} report ${viewers === 1 ? "viewer" : "viewers"}.`}
      />
      {locked && (
        <p className="mb-4 rounded-xl bg-blue-50 px-4 py-3 text-sm text-blue-900">
          The survey is open, so the roster can&apos;t be changed right now. You can still change who can view the report.
        </p>
      )}
      <div className="grid gap-6 xl:grid-cols-[1fr_20rem]">
        <RosterTable people={people} locked={locked} />
        <div className="content-start">
          <CoverageWidget coverage={coverage} />
        </div>
      </div>
    </>
  );
}
