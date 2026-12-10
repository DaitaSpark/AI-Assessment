import { afterAll, describe, expect, it } from "vitest";
import { asAdmin, asUser, buildWorld, closePool, expectDenied, rows, withRollback } from "./db";

afterAll(closePool);

describe("association aggregates", () => {
  it("association admins see their snapshot only once it covers enough organizations", () =>
    withRollback(async (tx) => {
      const w = await buildWorld(tx);
      await asAdmin(tx);
      await tx.query(
        "insert into public.association_aggregates (association_id, org_count, respondent_count, min_org_group_size, methodology_version, content) values ($1, 4, 40, 5, 'v', '{}'), ($2, 9, 90, 5, 'v', '{}')",
        [w.assocA, w.assocB],
      );
      const see = async (u: string) => {
        await asUser(tx, u);
        return (await rows<{ association_id: string }>(tx, "select association_id from public.association_aggregates where association_id in ($1, $2)", [w.assocA, w.assocB])).map((r) => r.association_id);
      };
      expect(await see(w.users.assocAdminA)).toEqual([]); // 4 < 5
      expect((await see(w.users.superAdmin)).length).toBe(2);
      for (const u of [w.users.orgAdminA1, w.users.viewerA1, w.users.stranger]) expect(await see(u)).toEqual([]);

      await asAdmin(tx);
      await tx.query("update public.association_aggregates set org_count = 5 where association_id = $1", [w.assocA]);
      expect(await see(w.users.assocAdminA)).toEqual([w.assocA]); // never B's

      await asUser(tx, w.users.assocAdminA);
      await expectDenied(tx, "update public.association_aggregates set org_count = 99");
      await expectDenied(tx, "insert into public.association_aggregates (association_id, org_count, respondent_count, min_org_group_size, methodology_version, content) values ($1, 9, 9, 1, 'v', '{}')", [w.assocB]);
    }));

  it("association_stats returns counts to the association's admins only", () =>
    withRollback(async (tx) => {
      const w = await buildWorld(tx);
      await asUser(tx, w.users.assocAdminA);
      const [s] = await rows<{ enrolled: number; min_org_group_size: number }>(tx, "select * from public.association_stats($1)", [w.assocA]);
      expect(s).toMatchObject({ enrolled: 2, min_org_group_size: 5 });
      await expectDenied(tx, "select * from public.association_stats($1)", [w.assocB]);
      await asUser(tx, w.users.orgAdminA1);
      await expectDenied(tx, "select * from public.association_stats($1)", [w.assocA]);
    }));
});
