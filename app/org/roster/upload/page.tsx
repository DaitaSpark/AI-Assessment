import { PageHeader } from "@/components/page-header";
import { requireOrgAdmin } from "@/lib/org/context";
import { RosterUpload } from "./roster-upload";

export const metadata = { title: "Upload roster" };

export default async function RosterUploadPage() {
  await requireOrgAdmin();
  return (
    <>
      <PageHeader
        title="Upload a spreadsheet"
        description="Add many people at once from a CSV or Excel file. You'll match your columns, check the rows, then import."
      />
      <RosterUpload />
    </>
  );
}
