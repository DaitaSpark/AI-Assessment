import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { SubNav } from "@/components/sub-nav";
import { SignupQueue } from "@/components/signups/signup-queue";
import { requireAssociationAdmin } from "@/lib/auth/session";
import { listSignups } from "@/lib/signups/queries";

export const metadata: Metadata = { title: "Sign-ups" };

export default async function AssociationSignupsPage({ searchParams }: PageProps<"/association/signups">) {
  const { associationMemberships } = await requireAssociationAdmin();
  const associationId = associationMemberships[0].associationId!;
  const sp = await searchParams;
  const view = sp.view === "all" ? "all" : "queue";
  const rows = await listSignups({ view, associationId });
  return (
    <>
      <PageHeader
        title="Sign-ups"
        description="Help confirm membership for sign-ups that didn't match your member list automatically."
      />
      <SubNav
        items={[
          { href: "/association/signups", label: "Needs review", exact: view === "queue" },
          { href: "/association/signups?view=all", label: "All sign-ups", exact: view === "all" },
        ]}
      />
      <SignupQueue rows={rows} hrefBase="/association/signups" />
    </>
  );
}
