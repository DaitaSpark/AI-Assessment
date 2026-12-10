import type { Metadata } from "next";
import { AppShell, type NavItem } from "@/components/app-shell/app-shell";
import { requireOrgAccess } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: { default: "Organization portal", template: "%s · Portal | DAIta Spark" },
};

export default async function OrgLayout({ children }: LayoutProps<"/org">) {
  const { user, orgMemberships } = await requireOrgAccess();
  const current = orgMemberships[0];
  const isAdmin = orgMemberships.some(
    (m) => m.role === "org_admin" && m.organizationId === current.organizationId,
  );

  const nav: NavItem[] = [
    { href: "/org", label: "Overview", exact: true },
    ...(isAdmin
      ? [
          { href: "/org/roster", label: "Roster" },
          { href: "/org/schedule", label: "Schedule" },
        ]
      : []),
    { href: "/org/progress", label: "Progress" },
    { href: "/org/report", label: "Report" },
  ];

  return (
    <AppShell
      areaLabel={current.organization?.name ?? "Organization"}
      nav={nav}
      userLabel={user.fullName ?? user.email}
    >
      {children}
    </AppShell>
  );
}
