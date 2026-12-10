import { PageHeader } from "@/components/page-header";
import { ComingSoon } from "@/components/coming-soon";

export const metadata = { title: "Report" };

export default function ReportPage() {
  return (
    <>
      <PageHeader title="Report" description="Your assessment report appears here once it's released." />
      <ComingSoon title="Assessment report" phase="Phase 6" />
    </>
  );
}
