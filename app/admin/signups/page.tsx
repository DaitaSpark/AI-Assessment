import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { SubNav } from "@/components/sub-nav";
import { buttonVariants } from "@/components/ui/button";
import { SignupQueue } from "@/components/signups/signup-queue";
import { listSignups } from "@/lib/signups/queries";

export const metadata: Metadata = { title: "Sign-ups" };

export default async function SignupsPage({ searchParams }: PageProps<"/admin/signups">) {
  const sp = await searchParams;
  const view = sp.view === "all" ? "all" : "queue";
  const rows = await listSignups({ view });
  return (
    <>
      <PageHeader
        title="Sign-ups"
        description="The verification exception queue: sign-ups that couldn't be matched to a member list automatically, and enrollments waiting because the last tier is full."
        actions={
          <Link href="/admin/signups/new" className={buttonVariants({ variant: "outline", className: "h-9 font-semibold" })}>
            Enter a sign-up on behalf of an organization
          </Link>
        }
      />
      <SubNav
        items={[
          { href: "/admin/signups", label: "Needs review", exact: view === "queue" },
          { href: "/admin/signups?view=all", label: "All sign-ups", exact: view === "all" },
        ]}
      />
      <SignupQueue rows={rows} hrefBase="/admin/signups" showAssociation />
    </>
  );
}
