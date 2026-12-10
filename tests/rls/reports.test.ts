import { afterAll, describe, expect, it } from "vitest";
import { asAdmin, asUser, buildWorld, closePool, expectDenied, rows, withRollback, type Tx, type World } from "./db";

afterAll(closePool);

async function report(tx: Tx, w: World, opts: { assessmentStatus?: string; payment?: string } = {}) {
  await asAdmin(tx);
  if (opts.payment) await tx.query("update public.organizations set payment_status = $2::public.payment_status where id = $1", [w.orgA1, opts.payment]);
  const [a] = await rows<{ id: string }>(
    tx,
    `insert into public.assessments (organization_id, proposed_start, proposed_end, approval_status, status)
     values ($1, now() - interval '20 days', now() - interval '1 day', 'approved', $2::public.assessment_status) returning id`,
    [w.orgA1, opts.assessmentStatus ?? "closed"],
  );
  const [r] = await rows<{ id: string }>(
    tx,
    "insert into public.reports (assessment_id, organization_id, methodology_version, content) values ($1, $2, 'v', '{}') returning id",
    [a.id, w.orgA1],
  );
  return r.id;
}

describe("reports", () => {
  it("drafts are visible only to super admins; released reports to the org's admins and viewers", () =>
    withRollback(async (tx) => {
      const w = await buildWorld(tx);
      const id = await report(tx, w);
      const visible = async (u: string) => {
        await asUser(tx, u);
        return (await rows(tx, "select id from public.reports where id = $1", [id])).length;
      };
      expect(await visible(w.users.superAdmin)).toBe(1);
      for (const u of [w.users.orgAdminA1, w.users.viewerA1, w.users.assocAdminA, w.users.orgAdminB1, w.users.stranger]) expect(await visible(u)).toBe(0);

      await asUser(tx, w.users.superAdmin);
      await tx.query("select public.set_report_release($1, true)", [id]);
      expect(await visible(w.users.orgAdminA1)).toBe(1);
      expect(await visible(w.users.viewerA1)).toBe(1);
      for (const u of [w.users.assocAdminA, w.users.orgAdminB1, w.users.stranger]) expect(await visible(u)).toBe(0);

      await asUser(tx, w.users.superAdmin);
      await tx.query("select public.set_report_release($1, false)", [id]);
      expect(await visible(w.users.viewerA1)).toBe(0);
    }));

  it("only super admins edit or release; release needs a closed survey and no outstanding payment", () =>
    withRollback(async (tx) => {
      const w = await buildWorld(tx);
      const id = await report(tx, w, { payment: "invoice_sent" });

      await asUser(tx, w.users.orgAdminA1);
      await expectDenied(tx, "select public.set_report_release($1, true)", [id]);
      expect((await tx.query("update public.reports set executive_summary = 'x' where id = $1", [id])).rowCount).toBe(0);
      await expectDenied(tx, "update public.reports set status = 'released' where id = $1", [id]);
      await expectDenied(tx, "insert into public.reports (assessment_id, organization_id, methodology_version, content) values (gen_random_uuid(), $1, 'v', '{}')", [w.orgA1]);

      await asUser(tx, w.users.superAdmin);
      const msg = await expectDenied(tx, "select public.set_report_release($1, true)", [id]);
      expect(msg).toMatch(/payment is outstanding/);
      await expectDenied(tx, "update public.reports set status = 'released' where id = $1", [id]); // column not grantable
      await tx.query("update public.reports set executive_summary = 'Strong start.' where id = $1", [id]);

      await asAdmin(tx);
      await tx.query("update public.organizations set payment_status = 'paid' where id = $1", [w.orgA1]);
      await asUser(tx, w.users.superAdmin);
      const [r] = await rows(tx, "select status, released_by from public.set_report_release($1, true)", [id]);
      expect(r).toEqual({ status: "released", released_by: w.users.superAdmin });
    }));

  it("can't release before the survey closes", () =>
    withRollback(async (tx) => {
      const w = await buildWorld(tx);
      const id = await report(tx, w, { assessmentStatus: "live" });
      await asUser(tx, w.users.superAdmin);
      expect(await expectDenied(tx, "select public.set_report_release($1, true)", [id])).toMatch(/not closed/);
    }));
});
