/**
 * Idempotent dev seed (AGENTS.md §11): fictitious IHG OA association,
 * Richardson Management Group, demo users and their memberships.
 *
 *   npm run db:seed
 *
 * Safe to re-run. Targets whatever project .env.local points at — never run
 * it against production.
 */
import { adminClient } from "./lib/script-env";
import { DEMO_ASSOCIATION, DEMO_ORGANIZATION, DEMO_USERS } from "../lib/demo/demo-data";
import { seedLaterPhases } from "./seed-phases";

const db = adminClient();

function fail(step: string, error: { message: string } | null): never {
  throw new Error(`${step}: ${error?.message ?? "unknown error"}`);
}

async function ensureUser(email: string, fullName: string): Promise<string> {
  const { data: existing, error } = await db
    .from("profiles")
    .select("id")
    .eq("email", email)
    .maybeSingle();
  if (error) fail(`lookup ${email}`, error);
  if (existing) {
    await db.from("profiles").update({ full_name: fullName }).eq("id", existing.id);
    return existing.id;
  }

  const { data, error: createError } = await db.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (createError || !data.user) fail(`create user ${email}`, createError);
  return data.user.id;
}

async function ensureAssociation(): Promise<string> {
  const { data, error } = await db
    .from("associations")
    .upsert(
      {
        name: DEMO_ASSOCIATION.name,
        slug: DEMO_ASSOCIATION.slug,
        branding: DEMO_ASSOCIATION.branding,
      },
      { onConflict: "slug" },
    )
    .select("id")
    .single();
  if (error || !data) fail("upsert association", error);
  return data.id;
}

async function ensureOrganization(associationId: string): Promise<string> {
  const { data: existing, error } = await db
    .from("organizations")
    .select("id")
    .eq("association_id", associationId)
    .eq("name", DEMO_ORGANIZATION.name)
    .maybeSingle();
  if (error) fail("lookup organization", error);
  if (existing) return existing.id;

  const { data, error: insertError } = await db
    .from("organizations")
    .insert({ association_id: associationId, name: DEMO_ORGANIZATION.name })
    .select("id")
    .single();
  if (insertError || !data) fail("insert organization", insertError);
  return data.id;
}

async function ensureMembership(
  userId: string,
  role: (typeof DEMO_USERS)[number]["role"],
  scope: { associationId?: string; organizationId?: string },
) {
  let query = db.from("memberships").select("id").eq("user_id", userId).eq("role", role);
  query = scope.associationId
    ? query.eq("association_id", scope.associationId)
    : query.is("association_id", null);
  query = scope.organizationId
    ? query.eq("organization_id", scope.organizationId)
    : query.is("organization_id", null);
  const { data: existing, error } = await query.maybeSingle();
  if (error) fail(`lookup membership ${role}`, error);
  if (existing) return;

  const { error: insertError } = await db.from("memberships").insert({
    user_id: userId,
    role,
    association_id: scope.associationId ?? null,
    organization_id: scope.organizationId ?? null,
  });
  if (insertError) fail(`insert membership ${role}`, insertError);
}

async function main() {
  console.log("Seeding…");
  const associationId = await ensureAssociation();
  const organizationId = await ensureOrganization(associationId);

  const userIds: Record<string, string> = {};
  for (const u of DEMO_USERS) {
    const userId = await ensureUser(u.email, u.fullName);
    userIds[u.email] = userId;
    if (u.role === "super_admin") await ensureMembership(userId, u.role, {});
    if (u.role === "association_admin") await ensureMembership(userId, u.role, { associationId });
    if (u.role === "org_admin" || u.role === "report_viewer") {
      await ensureMembership(userId, u.role, { organizationId });
    }
    console.log(`  ✓ ${u.email} (${u.role})`);
  }

  await seedLaterPhases(db, { associationId, organizationId, userIds });

  console.log(`Done. Association ${DEMO_ASSOCIATION.slug} = ${associationId}`);
  console.log(`      Organization "${DEMO_ORGANIZATION.name}" = ${organizationId}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
