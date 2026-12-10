import type { Metadata } from "next";
import { AppShell, type NavItem } from "@/components/app-shell/app-shell";
import { getOrgContext } from "@/lib/org/context";
import { switchOrganization } from "./actions";

export const metadata: Metadata = {
  title: { default: "Organization portal", template: "%s · Portal | DAIta Spark" },
};

export default async function OrgLayout({ children }: LayoutProps<"/org">) {
  const ctx = await getOrgContext();

  const nav: NavItem[] = [
    { href: "/org", label: "Overview", exact: true },
    ...(ctx.isAdmin
      ? [
          { href: "/org/roster", label: "Roster" },
          { href: "/org/schedule", label: "Schedule" },
        ]
      : []),
    { href: "/org/progress", label: "Progress" },
    { href: "/org/report", label: "Report" },
  ];

  const switcher =
    ctx.orgs.length > 1 ? (
      <form action={switchOrganization} className="flex items-center gap-2">
        <label htmlFor="org-switch" className="sr-only">
          Organization
        </label>
        <select
          id="org-switch"
          name="organizationId"
          defaultValue={ctx.org.id}
          className="h-9 rounded-lg border bg-white px-2 text-sm"
        >
          {ctx.orgs.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
        <button type="submit" className="h-9 rounded-lg px-3 text-sm font-semibold text-primary hover:bg-accent">
          Switch
        </button>
      </form>
    ) : null;

  return (
    <AppShell areaLabel={ctx.org.name} nav={nav} userLabel={ctx.user.fullName ?? ctx.user.email} switcher={switcher}>
      {children}
    </AppShell>
  );
}
