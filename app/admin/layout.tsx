import type { Metadata } from "next";
import { AppShell, type NavItem } from "@/components/app-shell/app-shell";
import { requireSuperAdmin } from "@/lib/auth/session";

export const metadata: Metadata = { title: { default: "Admin console", template: "%s · Admin | DAIta Spark" } };

const NAV: NavItem[] = [
  { href: "/admin", label: "Overview", exact: true },
  { href: "/admin/signups", label: "Sign-ups" },
  { href: "/admin/associations", label: "Associations" },
  { href: "/admin/organizations", label: "Organizations" },
  { href: "/admin/launches", label: "Launches" },
  { href: "/admin/reports", label: "Reports" },
  { href: "/admin/users", label: "Users & roles" },
  { href: "/admin/emails", label: "Email outbox" },
  { href: "/admin/audit", label: "Audit log" },
];

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const { user } = await requireSuperAdmin();
  return (
    <AppShell areaLabel="Super Admin" nav={NAV} userLabel={user.fullName ?? user.email}>
      {children}
    </AppShell>
  );
}
