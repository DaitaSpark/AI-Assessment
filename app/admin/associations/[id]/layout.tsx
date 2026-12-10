import { PageHeader } from "@/components/page-header";
import { SubNav } from "@/components/sub-nav";
import { Badge } from "@/components/ui/badge";
import { getAssociation } from "./data";
import { env } from "@/lib/env";

export default async function AssociationAdminLayout({ children, params }: LayoutProps<"/admin/associations/[id]">) {
  const { id } = await params;
  const a = await getAssociation(id);
  const base = `/admin/associations/${id}`;
  return (
    <>
      <PageHeader
        eyebrow="Association"
        title={a.name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            Sign-up link:{" "}
            <code className="rounded bg-white px-1.5 py-0.5 text-xs">{`${env.siteUrl}/join/${a.slug}`}</code>
            {!a.is_active && <Badge variant="outline">Inactive</Badge>}
          </span>
        }
      />
      <SubNav
        items={[
          { href: base, label: "Details & branding", exact: true },
          { href: `${base}/members`, label: "Member database" },
          { href: `${base}/tiers`, label: "Pricing tiers" },
          { href: `${base}/admins`, label: "Association admins" },
          { href: `${base}/results`, label: "Aggregate results" },
        ]}
      />
      {children}
    </>
  );
}
