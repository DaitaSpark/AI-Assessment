/**
 * RLS test harness.
 *
 * Every test runs inside a transaction on the dev database that is ALWAYS
 * rolled back, so fixtures never persist. Inside the transaction we switch
 * between the `postgres` role (fixture setup, bypasses RLS) and the
 * `authenticated` role with forged JWT claims (what PostgREST does for a
 * signed-in user), then assert what that user can see and change.
 */
import pg from "pg";
import { randomUUID } from "node:crypto";

export type Tx = pg.PoolClient;

let pool: pg.Pool | null = null;

function getPool() {
  if (!pool) {
    const connectionString = process.env.SUPABASE_DB_URL;
    if (!connectionString) throw new Error("SUPABASE_DB_URL missing (.env.local)");
    pool = new pg.Pool({ connectionString, max: 2 });
  }
  return pool;
}

export async function closePool() {
  await pool?.end();
  pool = null;
}

/** Run fn inside a transaction that is rolled back afterwards. */
export async function withRollback<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("begin");
    return await fn(client);
  } finally {
    await client.query("rollback").catch(() => {});
    client.release();
  }
}

/** Act as a signed-in user (role `authenticated`, JWT sub = userId). */
export async function asUser(tx: Tx, userId: string) {
  await tx.query("reset role");
  await tx.query("select set_config('request.jwt.claims', $1, true)", [
    JSON.stringify({ sub: userId, role: "authenticated", aud: "authenticated" }),
  ]);
  await tx.query("set local role authenticated");
}

/** Act as the anonymous API role. */
export async function asAnon(tx: Tx) {
  await tx.query("reset role");
  await tx.query("select set_config('request.jwt.claims', $1, true)", [
    JSON.stringify({ role: "anon" }),
  ]);
  await tx.query("set local role anon");
}

/** Back to the fixture-setup role (postgres; bypasses RLS). */
export async function asAdmin(tx: Tx) {
  await tx.query("reset role");
  await tx.query("select set_config('request.jwt.claims', '', true)");
}

/** Run a query expecting a permission/RLS error; returns the error message. */
export async function expectDenied(tx: Tx, sql: string, params: unknown[] = []): Promise<string> {
  await tx.query("savepoint expect_denied");
  try {
    await tx.query(sql, params);
  } catch (err) {
    await tx.query("rollback to savepoint expect_denied");
    return (err as Error).message;
  }
  await tx.query("release savepoint expect_denied");
  throw new Error(`Expected query to be denied but it succeeded: ${sql}`);
}

/** Row count a statement affected (0 = silently filtered by RLS). */
export async function affected(tx: Tx, sql: string, params: unknown[] = []): Promise<number> {
  const res = await tx.query(sql, params);
  return res.rowCount ?? 0;
}

export async function rows<T = Record<string, unknown>>(
  tx: Tx,
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  return (await tx.query(sql, params)).rows as T[];
}

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

export async function createAuthUser(tx: Tx, label: string): Promise<string> {
  const id = randomUUID();
  const email = `rls-${label}-${id.slice(0, 8)}@test.invalid`;
  await tx.query(
    `insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
     values ($1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', $2, $3, now(), now())`,
    [id, email, JSON.stringify({ full_name: label })],
  );
  return id;
}

export type World = Awaited<ReturnType<typeof buildWorld>>;

/**
 * Two associations (A, B), one org in each (A1, B1) plus a second org in A
 * (A2), and a user for every role. Later phases extend tenant data on top.
 */
export async function buildWorld(tx: Tx) {
  await asAdmin(tx);
  const suffix = randomUUID().slice(0, 8);

  const assoc = async (name: string) =>
    (
      await tx.query(
        "insert into public.associations (name, slug) values ($1, $2) returning id",
        [name, `rls-${name.toLowerCase()}-${suffix}`],
      )
    ).rows[0].id as string;
  const org = async (associationId: string, name: string) =>
    (
      await tx.query(
        "insert into public.organizations (association_id, name) values ($1, $2) returning id",
        [associationId, `${name} ${suffix}`],
      )
    ).rows[0].id as string;
  const member = async (
    userId: string,
    role: string,
    scope: { associationId?: string; organizationId?: string },
  ) =>
    tx.query(
      "insert into public.memberships (user_id, role, association_id, organization_id) values ($1, $2, $3, $4)",
      [userId, role, scope.associationId ?? null, scope.organizationId ?? null],
    );

  const assocA = await assoc("A");
  const assocB = await assoc("B");
  const orgA1 = await org(assocA, "OrgA1");
  const orgA2 = await org(assocA, "OrgA2");
  const orgB1 = await org(assocB, "OrgB1");

  const users = {
    superAdmin: await createAuthUser(tx, "super"),
    assocAdminA: await createAuthUser(tx, "assoc-admin-a"),
    orgAdminA1: await createAuthUser(tx, "org-admin-a1"),
    viewerA1: await createAuthUser(tx, "viewer-a1"),
    orgAdminB1: await createAuthUser(tx, "org-admin-b1"),
    stranger: await createAuthUser(tx, "stranger"),
  };

  await member(users.superAdmin, "super_admin", {});
  await member(users.assocAdminA, "association_admin", { associationId: assocA });
  await member(users.orgAdminA1, "org_admin", { organizationId: orgA1 });
  await member(users.viewerA1, "report_viewer", { organizationId: orgA1 });
  await member(users.orgAdminB1, "org_admin", { organizationId: orgB1 });

  return { assocA, assocB, orgA1, orgA2, orgB1, users, suffix };
}
