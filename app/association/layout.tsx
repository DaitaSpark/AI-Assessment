import type { Metadata } from "next";
import { AppShell, type NavItem } from "@/components/app-shell/app-shell";
import { requireAssociationAdmin } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: { default: "Association portal", template: "%s · Association | DAIta Spark" },
};

const NAV: NavItem[] = [
  { href: "/association", label: "Overview", exact: true },
  { href: "/association/signups", label: "Sign-ups" },
  { href: "/association/results", label: "Results" },
];

export default async function AssociationLayout({ children }: LayoutProps<"/association">) {
  const { user, associationMemberships } = await requireAssociationAdmin();
  const label = associationMemberships[0]?.association?.name ?? "Association";
  return (
    <AppShell areaLabel={label} nav={NAV} userLabel={user.fullName ?? user.email}>
      {children}
    </AppShell>
  );
}
