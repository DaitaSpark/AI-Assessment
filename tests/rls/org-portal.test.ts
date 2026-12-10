import { afterAll, describe, expect, it } from "vitest";
import { asAdmin, asUser, buildWorld, closePool, expectDenied, rows, withRollback, type Tx } from "./db";

afterAll(closePool);

async function addPerson(tx: Tx, orgId: string, email: string, extra: Record<string, unknown> = {}) {
  const p = { full_name: "Pat Person", title: "GM", role_level: "manager", is_field: true, ...extra };
  return (
    await tx.query(
      `insert into public.people (organization_id, full_name, title, email, role_level, is_field, status, user_id)
       values ($1, $2, $3, $4, $5, $6, coalesce($7, 'not_invited')::public.person_status, $8) returning id, status, user_id`,
      [orgId, p.full_name, p.title, email, p.role_level, p.is_field, (extra.status as string) ?? null, (extra.user_id as string) ?? null],
    )
  ).rows[0] as { id: string; status: string; user_id: string | null };
}

const future = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

describe("roster (people)", () => {
  it("only the org's point people and super admins can see and manage the roster", () =>
    withRollback(async (tx) => {
      const w = await buildWorld(tx);
      await asAdmin(tx);
      await addPerson(tx, w.orgA1, "a1@test.invalid");
      await addPerson(tx, w.orgB1, "b1@test.invalid");

      await asUser(tx, w.users.orgAdminA1);
      expect((await rows(tx, "select email from public.people")).map((r) => r.email)).toEqual(["a1@test.invalid"]);
      await addPerson(tx, w.orgA1, "new@test.invalid");
      await expectDenied(tx, "insert into public.people (organization_id, full_name, title, email, role_level, is_field) values ($1,'X','Y','x@test.invalid','manager',false)", [w.orgB1]);
      expect((await tx.query("update public.people set title = 'Hacked' where organization_id = $1", [w.orgB1])).rowCount).toBe(0);
      expect((await tx.query("delete from public.people where organization_id = $1", [w.orgB1])).rowCount).toBe(0);

      for (const u of [w.users.viewerA1, w.users.assocAdminA, w.users.stranger]) {
        await asUser(tx, u);
        expect(await rows(tx, "select id from public.people")).toEqual([]);
      }

      await asUser(tx, w.users.superAdmin);
      expect((await rows(tx, "select id from public.people where organization_id in ($1, $2)", [w.orgA1, w.orgB1])).length).toBe(3);
    }));

  it("point people cannot set system-managed status or account links, or move people between orgs", () =>
    withRollback(async (tx) => {
      const w = await buildWorld(tx);
      await asUser(tx, w.users.orgAdminA1);
      const p = await addPerson(tx, w.orgA1, "p@test.invalid", { status: "completed", user_id: w.users.stranger });
      expect(p).toMatchObject({ status: "not_invited", user_id: null });

      await tx.query("update public.people set status = 'completed', user_id = $2 where id = $1", [p.id, w.users.stranger]);
      await tx.query("update public.people set organization_id = $2 where id = $1", [p.id, w.orgB1]); // silently ignored
      const [after] = await rows(tx, "select status, user_id, organization_id from public.people where id = $1", [p.id]);
      expect(after).toEqual({ status: "not_invited", user_id: null, organization_id: w.orgA1 });
    }));

  it("emails are unique per organization (case-insensitive)", () =>
    withRollback(async (tx) => {
      const w = await buildWorld(tx);
      await asUser(tx, w.users.orgAdminA1);
      await addPerson(tx, w.orgA1, "dup@test.invalid");
      await expectDenied(tx, "insert into public.people (organization_id, full_name, title, email, role_level, is_field) values ($1,'X','Y','dup@test.invalid','manager',false)", [w.orgA1]);
      await expectDenied(tx, "insert into public.people (organization_id, full_name, title, email, role_level, is_field) values ($1,'X','Y','Upper@Test.invalid','manager',false)", [w.orgA1]);
    }));
});

describe("assessments (survey window + launch approval)", () => {
  it("point person proposes a window; it goes to review; only a super admin can approve", () =>
    withRollback(async (tx) => {
      const w = await buildWorld(tx);
      await asUser(tx, w.users.orgAdminA1);
      const [a] = await rows<{ id: string; approval_status: string; status: string }>(
        tx,
        "select id, approval_status, status from public.propose_assessment_window($1, $2, $3)",
        [w.orgA1, future(10), future(24)],
      );
      expect(a).toMatchObject({ approval_status: "pending_review", status: "planning" });

      // no direct writes, no self-approval
      await expectDenied(tx, "update public.assessments set approval_status = 'approved' where id = $1", [a.id]);
      await expectDenied(tx, "select public.review_assessment($1, 'approve')", [a.id]);
      await expectDenied(tx, "insert into public.assessments (organization_id) values ($1)", [w.orgA1]);

      // other tenants can't propose for this org or see it
      await asUser(tx, w.users.orgAdminB1);
      await expectDenied(tx, "select public.propose_assessment_window($1, $2, $3)", [w.orgA1, future(10), future(20)]);
      expect(await rows(tx, "select id from public.assessments where id = $1", [a.id])).toEqual([]);
      await asUser(tx, w.users.assocAdminA);
      expect(await rows(tx, "select id from public.assessments where id = $1", [a.id])).toEqual([]);

      // report viewers can see the dates
      await asUser(tx, w.users.viewerA1);
      expect((await rows(tx, "select id from public.assessments where id = $1", [a.id])).length).toBe(1);

      await asUser(tx, w.users.superAdmin);
      await expectDenied(tx, "select public.review_assessment($1, 'request_changes', '')", [a.id]);
      const [r] = await rows(tx, "select approval_status, status, reviewed_by from public.review_assessment($1, 'approve')", [a.id]);
      expect(r).toEqual({ approval_status: "approved", status: "scheduled", reviewed_by: w.users.superAdmin });
      await expectDenied(tx, "select public.review_assessment($1, 'approve')", [a.id]);
    }));

  it("rejects bad windows and inactive organizations; re-proposing resets approval", () =>
    withRollback(async (tx) => {
      const w = await buildWorld(tx);
      await asUser(tx, w.users.orgAdminA1);
      await expectDenied(tx, "select public.propose_assessment_window($1, $2, $3)", [w.orgA1, future(10), future(5)]);
      await expectDenied(tx, "select public.propose_assessment_window($1, $2, $3)", [w.orgA1, future(-1), future(5)]);
      await expectDenied(tx, "select public.propose_assessment_window($1, $2, $3)", [w.orgA1, future(1), future(120)]);

      const [a] = await rows<{ id: string }>(tx, "select id from public.propose_assessment_window($1, $2, $3)", [w.orgA1, future(10), future(20)]);
      await asUser(tx, w.users.superAdmin);
      await tx.query("select public.review_assessment($1, 'request_changes', 'Please give people two weeks.')", [a.id]);
      await asUser(tx, w.users.orgAdminA1);
      const [again] = await rows(tx, "select id, approval_status, review_notes from public.propose_assessment_window($1, $2, $3)", [w.orgA1, future(10), future(30)]);
      expect(again).toMatchObject({ id: a.id, approval_status: "pending_review" });

      await asAdmin(tx);
      await tx.query("update public.organizations set status = 'awaiting_payment' where id = $1", [w.orgA1]);
      await asUser(tx, w.users.orgAdminA1);
      await expectDenied(tx, "select public.propose_assessment_window($1, $2, $3)", [w.orgA1, future(10), future(20)]);
    }));
});
