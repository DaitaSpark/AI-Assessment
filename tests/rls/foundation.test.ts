import { afterAll, describe, expect, it } from "vitest";
import {
  affected,
  asAdmin,
  asAnon,
  asUser,
  buildWorld,
  closePool,
  expectDenied,
  rows,
  withRollback,
} from "./db";

afterAll(closePool);

const ids = (r: { id: string }[]) => r.map((x) => x.id).sort();

describe("associations RLS", () => {
  it("super admin sees all; association admin sees own; org users see their association; strangers see none", () =>
    withRollback(async (tx) => {
      const w = await buildWorld(tx);
      const q = "select id from public.associations where id = any($1)";
      const both = [[w.assocA, w.assocB]];

      await asUser(tx, w.users.superAdmin);
      expect(ids(await rows(tx, q, both))).toEqual([w.assocA, w.assocB].sort());

      await asUser(tx, w.users.assocAdminA);
      expect(ids(await rows(tx, q, both))).toEqual([w.assocA]);

      await asUser(tx, w.users.orgAdminA1);
      expect(ids(await rows(tx, q, both))).toEqual([w.assocA]);

      await asUser(tx, w.users.viewerA1);
      expect(ids(await rows(tx, q, both))).toEqual([w.assocA]);

      await asUser(tx, w.users.orgAdminB1);
      expect(ids(await rows(tx, q, both))).toEqual([w.assocB]);

      await asUser(tx, w.users.stranger);
      expect(await rows(tx, q, both)).toEqual([]);
    }));

  it("only super admins can create/update/delete associations", () =>
    withRollback(async (tx) => {
      const w = await buildWorld(tx);

      await asUser(tx, w.users.assocAdminA);
      await expectDenied(
        tx,
        "insert into public.associations (name, slug) values ('Nope', 'nope-' || $1)",
        [w.suffix],
      );
      expect(
        await affected(tx, "update public.associations set name = 'hacked' where id = $1", [w.assocA]),
      ).toBe(0);
      expect(await affected(tx, "delete from public.associations where id = $1", [w.assocB])).toBe(0);

      await asUser(tx, w.users.superAdmin);
      expect(
        await affected(tx, "update public.associations set name = 'Renamed' where id = $1", [w.assocA]),
      ).toBe(1);
    }));

  it("anon has no access at all", () =>
    withRollback(async (tx) => {
      await buildWorld(tx);
      await asAnon(tx);
      await expectDenied(tx, "select id from public.associations limit 1");
      await expectDenied(tx, "select id from public.organizations limit 1");
      await expectDenied(tx, "select id from public.memberships limit 1");
      await expectDenied(tx, "select id from public.profiles limit 1");
      await expectDenied(tx, "select id from public.audit_log limit 1");
    }));
});

describe("organizations RLS", () => {
  it("scopes organizations by role", () =>
    withRollback(async (tx) => {
      const w = await buildWorld(tx);
      const q = "select id from public.organizations where id = any($1)";
      const all = [[w.orgA1, w.orgA2, w.orgB1]];

      await asUser(tx, w.users.superAdmin);
      expect(ids(await rows(tx, q, all))).toEqual([w.orgA1, w.orgA2, w.orgB1].sort());

      // association admin sees every org in their association, none outside
      await asUser(tx, w.users.assocAdminA);
      expect(ids(await rows(tx, q, all))).toEqual([w.orgA1, w.orgA2].sort());

      // org users see only their own org — not sibling orgs in the association
      await asUser(tx, w.users.orgAdminA1);
      expect(ids(await rows(tx, q, all))).toEqual([w.orgA1]);
      await asUser(tx, w.users.viewerA1);
      expect(ids(await rows(tx, q, all))).toEqual([w.orgA1]);

      await asUser(tx, w.users.stranger);
      expect(await rows(tx, q, all)).toEqual([]);
    }));

  it("only super admins write organizations", () =>
    withRollback(async (tx) => {
      const w = await buildWorld(tx);
      for (const u of [w.users.assocAdminA, w.users.orgAdminA1, w.users.viewerA1]) {
        await asUser(tx, u);
        await expectDenied(
          tx,
          "insert into public.organizations (association_id, name) values ($1, 'X')",
          [w.assocA],
        );
        expect(
          await affected(tx, "update public.organizations set name = 'X' where id = $1", [w.orgA1]),
        ).toBe(0);
        expect(await affected(tx, "delete from public.organizations where id = $1", [w.orgA1])).toBe(0);
      }
      await asUser(tx, w.users.superAdmin);
      expect(
        await affected(tx, "update public.organizations set name = 'Renamed' where id = $1", [w.orgA1]),
      ).toBe(1);
    }));
});

describe("memberships RLS", () => {
  it("users see their own memberships; point people see their org's; association admins see their association's", () =>
    withRollback(async (tx) => {
      const w = await buildWorld(tx);
      const q = "select user_id, role from public.memberships where user_id = any($1)";
      const everyone = [Object.values(w.users)];

      await asUser(tx, w.users.stranger);
      expect(await rows(tx, q, everyone)).toEqual([]);

      await asUser(tx, w.users.viewerA1);
      const viewerSees = await rows<{ user_id: string }>(tx, q, everyone);
      expect(viewerSees.map((r) => r.user_id)).toEqual([w.users.viewerA1]);

      await asUser(tx, w.users.orgAdminA1);
      const adminSees = (await rows<{ user_id: string }>(tx, q, everyone)).map((r) => r.user_id).sort();
      expect(adminSees).toEqual([w.users.orgAdminA1, w.users.viewerA1].sort());

      await asUser(tx, w.users.assocAdminA);
      const assocSees = (await rows<{ user_id: string }>(tx, q, everyone)).map((r) => r.user_id);
      expect(assocSees).toEqual([w.users.assocAdminA]);

      await asUser(tx, w.users.superAdmin);
      expect((await rows(tx, q, everyone)).length).toBe(5);
    }));

  it("non-super-admins cannot grant themselves roles", () =>
    withRollback(async (tx) => {
      const w = await buildWorld(tx);
      await asUser(tx, w.users.orgAdminA1);
      await expectDenied(
        tx,
        "insert into public.memberships (user_id, role) values ($1, 'super_admin')",
        [w.users.orgAdminA1],
      );
      await expectDenied(
        tx,
        "insert into public.memberships (user_id, role, organization_id) values ($1, 'org_admin', $2)",
        [w.users.orgAdminA1, w.orgB1],
      );
      expect(
        await affected(tx, "update public.memberships set role = 'super_admin' where user_id = $1", [
          w.users.orgAdminA1,
        ]),
      ).toBe(0);
    }));

  it("rejects role/scope mismatches", () =>
    withRollback(async (tx) => {
      const w = await buildWorld(tx);
      await asAdmin(tx);
      const msg = await expectDenied(
        tx,
        "insert into public.memberships (user_id, role, association_id) values ($1, 'org_admin', $2)",
        [w.users.stranger, w.assocA],
      );
      expect(msg).toMatch(/memberships_scope_matches_role/);
    }));
});

describe("profiles RLS", () => {
  it("profile is auto-created; users read/update only their own name", () =>
    withRollback(async (tx) => {
      const w = await buildWorld(tx);
      await asUser(tx, w.users.orgAdminA1);

      const own = await rows<{ id: string; full_name: string }>(
        tx,
        "select id, full_name from public.profiles where id = $1",
        [w.users.orgAdminA1],
      );
      expect(own).toHaveLength(1);
      expect(own[0].full_name).toBe("org-admin-a1");

      expect(
        await rows(tx, "select id from public.profiles where id = $1", [w.users.orgAdminB1]),
      ).toEqual([]);

      expect(
        await affected(tx, "update public.profiles set full_name = 'Tom' where id = $1", [
          w.users.orgAdminA1,
        ]),
      ).toBe(1);
      expect(
        await affected(tx, "update public.profiles set full_name = 'X' where id = $1", [
          w.users.orgAdminB1,
        ]),
      ).toBe(0);
      // email is not user-editable
      await expectDenied(tx, "update public.profiles set email = 'x@y.z' where id = $1", [
        w.users.orgAdminA1,
      ]);
    }));
});

describe("audit_log", () => {
  it("records admin changes with the acting user; only super admins can read", () =>
    withRollback(async (tx) => {
      const w = await buildWorld(tx);

      await asUser(tx, w.users.superAdmin);
      await tx.query("update public.organizations set name = 'Audited' where id = $1", [w.orgA1]);
      const entries = await rows<{ actor_user_id: string; action: string; before: { name: string }; after: { name: string } }>(
        tx,
        "select actor_user_id, action, before, after from public.audit_log where entity = 'organizations' and entity_id = $1 and action = 'update'",
        [w.orgA1],
      );
      expect(entries).toHaveLength(1);
      expect(entries[0].actor_user_id).toBe(w.users.superAdmin);
      expect(entries[0].after.name).toBe("Audited");

      await asUser(tx, w.users.assocAdminA);
      expect(
        await rows(tx, "select id from public.audit_log where entity_id = $1", [w.orgA1]),
      ).toEqual([]);
      await expectDenied(
        tx,
        "insert into public.audit_log (action, entity) values ('forged', 'x')",
      );
    }));

  it("is append-only even for privileged roles", () =>
    withRollback(async (tx) => {
      await buildWorld(tx);
      await asAdmin(tx);
      const msg = await expectDenied(tx, "delete from public.audit_log where true");
      expect(msg).toMatch(/append-only/);
      const msg2 = await expectDenied(tx, "update public.audit_log set action = 'x' where true");
      expect(msg2).toMatch(/append-only/);
    }));
});
