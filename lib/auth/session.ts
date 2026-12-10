import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/database.types";

export type AppRole = Database["public"]["Enums"]["app_role"];

export type CurrentUser = {
  id: string;
  email: string;
  fullName: string | null;
};

export type Membership = {
  id: string;
  role: AppRole;
  associationId: string | null;
  organizationId: string | null;
  association: { id: string; name: string; slug: string } | null;
  organization: { id: string; name: string; associationId: string } | null;
};

/**
 * The signed-in user, verified server-side (JWT signature checked by
 * getClaims). Memoized per request. Returns null when signed out.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims?.sub) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, email")
    .eq("id", claims.sub)
    .maybeSingle();

  return {
    id: claims.sub,
    email: profile?.email ?? (claims.email as string | undefined) ?? "",
    fullName: profile?.full_name ?? null,
  };
});

/** The signed-in user's own memberships (RLS returns only theirs + visible). */
export const getMyMemberships = cache(async (): Promise<Membership[]> => {
  const user = await getCurrentUser();
  if (!user) return [];

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("memberships")
    .select(
      "id, role, association_id, organization_id, associations(id, name, slug), organizations(id, name, association_id)",
    )
    .eq("user_id", user.id);

  if (error) throw new Error(`Failed to load memberships: ${error.message}`);

  return (data ?? []).map((m) => ({
    id: m.id,
    role: m.role,
    associationId: m.association_id,
    organizationId: m.organization_id,
    association: m.associations
      ? { id: m.associations.id, name: m.associations.name, slug: m.associations.slug }
      : null,
    organization: m.organizations
      ? {
          id: m.organizations.id,
          name: m.organizations.name,
          associationId: m.organizations.association_id,
        }
      : null,
  }));
});

export function hasRole(memberships: Membership[], role: AppRole) {
  return memberships.some((m) => m.role === role);
}

/** Where to send a user after sign-in, by highest-privilege role. */
export function homePathFor(memberships: Membership[]): string {
  if (hasRole(memberships, "super_admin")) return "/admin";
  if (hasRole(memberships, "association_admin")) return "/association";
  if (hasRole(memberships, "org_admin") || hasRole(memberships, "report_viewer")) return "/org";
  return "/no-access";
}

export async function requireUser(nextPath?: string): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) {
    redirect(nextPath ? `/login?next=${encodeURIComponent(nextPath)}` : "/login");
  }
  return user;
}

export async function requireSuperAdmin() {
  const user = await requireUser("/admin");
  const memberships = await getMyMemberships();
  if (!hasRole(memberships, "super_admin")) redirect("/no-access");
  return { user, memberships };
}

export async function requireAssociationAdmin() {
  const user = await requireUser("/association");
  const memberships = await getMyMemberships();
  const associationMemberships = memberships.filter((m) => m.role === "association_admin");
  if (associationMemberships.length === 0) redirect("/no-access");
  return { user, memberships, associationMemberships };
}

export async function requireOrgAccess() {
  const user = await requireUser("/org");
  const memberships = await getMyMemberships();
  const orgMemberships = memberships.filter(
    (m) => m.role === "org_admin" || m.role === "report_viewer",
  );
  if (orgMemberships.length === 0) redirect("/no-access");
  return { user, memberships, orgMemberships };
}
