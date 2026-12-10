import { PageHeader } from "@/components/page-header";
import { ComingSoon } from "@/components/coming-soon";

export const metadata = { title: "Progress" };

export default function ProgressPage() {
  return (
    <>
      <PageHeader title="Progress" description="Response rates appear here once the survey opens." />
      <ComingSoon title="Response progress" phase="Phase 5" />
    </>
  );
}
