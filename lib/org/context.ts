import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireOrgAccess } from "@/lib/auth/session";
import { parseBranding, parseSettings } from "@/lib/associations/branding";

export const CURRENT_ORG_COOKIE = "current_org";

/**
 * The organization the signed-in user is working in. Users can belong to more
 * than one organization; the choice is kept in a cookie and always checked
 * against their memberships (the cookie alone grants nothing).
 */
export const getOrgContext = cache(async () => {
  const { user, orgMemberships } = await requireOrgAccess();
  const orgIds = [...new Set(orgMemberships.map((m) => m.organizationId!))];
  const wanted = (await cookies()).get(CURRENT_ORG_COOKIE)?.value;
  const orgId = wanted && orgIds.includes(wanted) ? wanted : orgIds[0];

  const roles = orgMemberships.filter((m) => m.organizationId === orgId).map((m) => m.role);
  const supabase = await createClient();
  const { data: org, error } = await supabase
    .from("organizations")
    .select(
      "id, name, status, association_id, point_person_name, point_person_email, activated_at, payment_status, associations(id, name, slug, branding, settings)",
    )
    .eq("id", orgId)
    .single();
  if (error || !org) throw new Error(`Could not load organization: ${error?.message}`);

  const orgs = orgIds.map((id) => ({
    id,
    name: orgMemberships.find((m) => m.organizationId === id)?.organization?.name ?? "Organization",
  }));

  return {
    user,
    org,
    association: org.associations
      ? {
          id: org.associations.id,
          name: org.associations.name,
          branding: parseBranding(org.associations.branding),
          settings: parseSettings(org.associations.settings),
        }
      : null,
    orgs,
    roles,
    isAdmin: roles.includes("org_admin"),
    canViewReport: roles.includes("org_admin") || roles.includes("report_viewer"),
  };
});

export type OrgContext = Awaited<ReturnType<typeof getOrgContext>>;

/** Point-person-only pages and actions. */
export async function requireOrgAdmin() {
  const ctx = await getOrgContext();
  if (!ctx.isAdmin) redirect("/org");
  return ctx;
}
