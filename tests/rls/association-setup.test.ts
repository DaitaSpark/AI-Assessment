import { afterAll, describe, expect, it } from "vitest";
import { affected, asAdmin, asAnon, asUser, buildWorld, closePool, expectDenied, rows, withRollback, type Tx, type World } from "./db";

afterAll(closePool);

async function seedSetup(tx: Tx, w: World) {
  await asAdmin(tx);
  const imp = async (assoc: string) =>
    (
      await tx.query(
        `insert into public.association_member_imports (association_id, file_name, storage_path, status)
         values ($1, 'm.csv', 'x/m.csv', 'completed') returning id`,
        [assoc],
      )
    ).rows[0].id as string;
  const impA = await imp(w.assocA);
  const impB = await imp(w.assocB);
  await tx.query(
    `insert into public.association_members (association_id, import_id, org_name, normalized_name)
     values ($1, $2, 'Alpha LLC', 'alpha'), ($3, $4, 'Beta Inc', 'beta')`,
    [w.assocA, impA, w.assocB, impB],
  );
  await tx.query(
    `insert into public.pricing_tiers (association_id, sort_order, label, max_orgs, price_cents)
     values ($1, 1, 'Free', 10, 0), ($2, 1, 'Free', 10, 0)`,
    [w.assocA, w.assocB],
  );
  await tx.query(
    `insert into public.email_outbox (template, to_email, subject, html, association_id)
     values ('t', 'a@test.invalid', 's', '<p>x</p>', $1)`,
    [w.assocA],
  );
  return { impA, impB };
}

describe("member database RLS", () => {
  it("super admin sees all; association admin sees only their association; org users and strangers see nothing", () =>
    withRollback(async (tx) => {
      const w = await buildWorld(tx);
      await seedSetup(tx, w);
      const q = "select org_name from public.association_members where association_id = any($1) order by 1";
      const both = [[w.assocA, w.assocB]];

      await asUser(tx, w.users.superAdmin);
      expect((await rows(tx, q, both)).map((r) => r.org_name)).toEqual(["Alpha LLC", "Beta Inc"]);

      await asUser(tx, w.users.assocAdminA);
      expect((await rows(tx, q, both)).map((r) => r.org_name)).toEqual(["Alpha LLC"]);
      expect((await rows(tx, "select id from public.association_member_imports where association_id = any($1)", both)).length).toBe(1);

      for (const u of [w.users.orgAdminA1, w.users.viewerA1, w.users.stranger]) {
        await asUser(tx, u);
        expect(await rows(tx, q, both)).toEqual([]);
        expect(await rows(tx, "select id from public.association_member_imports where association_id = any($1)", both)).toEqual([]);
      }
    }));

  it("association admins cannot modify the member database", () =>
    withRollback(async (tx) => {
      const w = await buildWorld(tx);
      const { impA } = await seedSetup(tx, w);
      await asUser(tx, w.users.assocAdminA);
      await expectDenied(
        tx,
        "insert into public.association_members (association_id, import_id, org_name, normalized_name) values ($1, $2, 'Sneaky', 'sneaky')",
        [w.assocA, impA],
      );
      expect(await affected(tx, "delete from public.association_members where association_id = $1", [w.assocA])).toBe(0);
      expect(await affected(tx, "update public.association_member_imports set status = 'superseded' where id = $1", [impA])).toBe(0);
    }));

  it("allows only one current import per association", () =>
    withRollback(async (tx) => {
      const w = await buildWorld(tx);
      await seedSetup(tx, w);
      await asAdmin(tx);
      const msg = await expectDenied(
        tx,
        `insert into public.association_member_imports (association_id, file_name, storage_path, status) values ($1, 'b.csv', 'x/b.csv', 'completed')`,
        [w.assocA],
      );
      expect(msg).toMatch(/one_current/);
    }));
});

describe("pricing tiers RLS + save_pricing_tiers", () => {
  it("is readable by super/association admins only", () =>
    withRollback(async (tx) => {
      const w = await buildWorld(tx);
      await seedSetup(tx, w);
      const q = "select association_id from public.pricing_tiers where association_id = any($1)";
      const both = [[w.assocA, w.assocB]];
      await asUser(tx, w.users.assocAdminA);
      expect((await rows(tx, q, both)).map((r) => r.association_id)).toEqual([w.assocA]);
      await asUser(tx, w.users.orgAdminA1);
      expect(await rows(tx, q, both)).toEqual([]);
    }));

  it("only super admins can save tiers, and saving reorders/replaces atomically", () =>
    withRollback(async (tx) => {
      const w = await buildWorld(tx);
      await seedSetup(tx, w);
      const tiers = JSON.stringify([
        { label: "First", max_orgs: "5", price_cents: 0 },
        { label: "Second", max_orgs: "", price_cents: 100000 },
      ]);

      await asUser(tx, w.users.assocAdminA);
      const denied = await expectDenied(tx, "select * from public.save_pricing_tiers($1, $2::jsonb)", [w.assocA, tiers]);
      expect(denied).toMatch(/not authorized/);

      await asUser(tx, w.users.superAdmin);
      const saved = await rows<{ label: string; sort_order: number; max_orgs: number | null }>(
        tx,
        "select label, sort_order, max_orgs from public.save_pricing_tiers($1, $2::jsonb)",
        [w.assocA, tiers],
      );
      expect(saved).toEqual([
        { label: "First", sort_order: 1, max_orgs: 5 },
        { label: "Second", sort_order: 2, max_orgs: null },
      ]);

      // swap order by id — exercises the deferred unique constraint
      const ids = await rows<{ id: string }>(tx, "select id from public.pricing_tiers where association_id = $1 order by sort_order", [w.assocA]);
      const swapped = JSON.stringify([
        { id: ids[1].id, label: "Second", max_orgs: "5", price_cents: 100000 },
        { id: ids[0].id, label: "First", max_orgs: "", price_cents: 0 },
      ]);
      const reordered = await rows<{ id: string }>(tx, "select id from public.save_pricing_tiers($1, $2::jsonb)", [w.assocA, swapped]);
      expect(reordered.map((r) => r.id)).toEqual([ids[1].id, ids[0].id]);
    }));
});

describe("email outbox RLS", () => {
  it("is readable only by super admins and never writable by users", () =>
    withRollback(async (tx) => {
      const w = await buildWorld(tx);
      await seedSetup(tx, w);
      await asUser(tx, w.users.superAdmin);
      expect((await rows(tx, "select id from public.email_outbox where association_id = $1", [w.assocA])).length).toBe(1);
      await asUser(tx, w.users.assocAdminA);
      expect(await rows(tx, "select id from public.email_outbox where association_id = $1", [w.assocA])).toEqual([]);
      await expectDenied(tx, "insert into public.email_outbox (template, to_email, subject, html) values ('x','x@x.x','x','x')");
      await asAnon(tx);
      await expectDenied(tx, "select id from public.email_outbox limit 1");
    }));
});

describe("storage policies", () => {
  it("member-imports bucket objects are visible to super admins only", () =>
    withRollback(async (tx) => {
      const w = await buildWorld(tx);
      await asAdmin(tx);
      await tx.query(
        "insert into storage.objects (bucket_id, name, owner_id) values ('member-imports', $1, null)",
        [`${w.assocA}/rls-test/file.csv`],
      );
      const q = "select name from storage.objects where bucket_id = 'member-imports' and name = $1";
      await asUser(tx, w.users.superAdmin);
      expect(await rows(tx, q, [`${w.assocA}/rls-test/file.csv`])).toHaveLength(1);
      for (const u of [w.users.assocAdminA, w.users.orgAdminA1]) {
        await asUser(tx, u);
        expect(await rows(tx, q, [`${w.assocA}/rls-test/file.csv`])).toEqual([]);
      }
    }));
});
