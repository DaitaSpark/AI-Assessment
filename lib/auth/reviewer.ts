import "server-only";
import { redirect } from "next/navigation";
import { getMyMemberships, hasRole, requireUser } from "./session";

/**
 * Sign-up reviewers: super admins (any association) and association admins
 * (their own association) — AGENTS.md §3B.7.
 */
export async function requireReviewerFor(associationId: string) {
  const user = await requireUser();
  const memberships = await getMyMemberships();
  const ok =
    hasRole(memberships, "super_admin") ||
    memberships.some((m) => m.role === "association_admin" && m.associationId === associationId);
  if (!ok) redirect("/no-access");
  return { user, isSuperAdmin: hasRole(memberships, "super_admin") };
}
