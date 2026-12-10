import { afterAll, describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { asAdmin, asUser, buildWorld, closePool, expectDenied, rows, withRollback, type Tx, type World } from "./db";

afterAll(closePool);

/** A live assessment for org A1 with `n` invited people spread over locations. */
async function liveSurvey(tx: Tx, w: World, people: { location: string; field: boolean; status: string }[]) {
  await asAdmin(tx);
  const [a] = await rows<{ id: string }>(
    tx,
    `insert into public.assessments (organization_id, proposed_start, proposed_end, approval_status, status, launched_at)
     values ($1, now() - interval '1 day', now() + interval '10 days', 'approved', 'live', now() - interval '1 day') returning id`,
    [w.orgA1],
  );
  for (const [i, p] of people.entries()) {
    const [person] = await rows<{ id: string }>(
      tx,
      `insert into public.people (organization_id, full_name, title, email, role_level, location, is_field)
       values ($1, 'P', 'T', $2, 'manager', $3, $4) returning id`,
      [w.orgA1, `p${i}-${w.suffix}@test.invalid`, p.location, p.field],
    );
    await tx.query(
      `insert into public.survey_invitations (assessment_id, organization_id, person_id, token, status, expires_at)
       values ($1, $2, $3, $4, $5::public.invitation_status, now() + interval '10 days')`,
      [a.id, w.orgA1, person.id, randomBytes(32).toString("base64url"), p.status],
    );
  }
  await tx.query(
    `insert into public.survey_responses (assessment_id, organization_id, respondent_key, instrument_version, answers, completed_at)
     values ($1, $2, 'k1', 'v', '{"q1": 5}', now())`,
    [a.id, w.orgA1],
  );
  return a.id;
}

describe("survey invitations and responses", () => {
  it("nobody but the service role can read tokens or answers", () =>
    withRollback(async (tx) => {
      const w = await buildWorld(tx);
      await liveSurvey(tx, w, [{ location: "HQ", field: false, status: "sent" }]);

      for (const u of [w.users.superAdmin, w.users.orgAdminA1, w.users.viewerA1, w.users.assocAdminA, w.users.stranger]) {
        await asUser(tx, u);
        await expectDenied(tx, "select token from public.survey_invitations");
        await expectDenied(tx, "select answers from public.survey_responses");
        await expectDenied(tx, "insert into public.survey_responses (assessment_id, organization_id, respondent_key, instrument_version) values (gen_random_uuid(), gen_random_uuid(), 'x', 'v')");
      }

      // super admin can see invitation status (without token); org users can't see invitations at all
      await asUser(tx, w.users.superAdmin);
      expect((await rows(tx, "select status from public.survey_invitations where organization_id = $1", [w.orgA1])).length).toBe(1);
      await asUser(tx, w.users.orgAdminA1);
      expect(await rows(tx, "select status from public.survey_invitations")).toEqual([]);
    }));
});

describe("assessment_progress", () => {
  const spread = [
    ...Array.from({ length: 6 }, (_, i) => ({ location: "HQ", field: false, status: i < 4 ? "completed" : "sent" })),
    ...Array.from({ length: 5 }, (_, i) => ({ location: "Austin", field: true, status: i < 1 ? "completed" : i < 3 ? "started" : "opened" })),
    { location: "Tiny Inn", field: true, status: "completed" },
    { location: "Small Suites", field: true, status: "sent" },
  ];

  it("org members see progress; small groups are merged or hidden; other tenants are refused", () =>
    withRollback(async (tx) => {
      const w = await buildWorld(tx);
      const id = await liveSurvey(tx, w, spread);

      await asUser(tx, w.users.viewerA1);
      const r = await rows<{ dimension: string; group_key: string; invited: number | null; started: number | null; completed: number | null; suppressed: boolean }>(
        tx,
        "select * from public.assessment_progress($1)",
        [id],
      );
      const get = (d: string, k: string) => r.find((x) => x.dimension === d && x.group_key === k);
      expect(get("overall", "All participants")).toMatchObject({ invited: 13, started: 8, completed: 6 });
      expect(get("location", "HQ")).toMatchObject({ invited: 6, completed: 4, suppressed: false });
      expect(get("location", "Austin")).toMatchObject({ invited: 5, started: 3, completed: 1 });
      // Tiny Inn (1) + Small Suites (1) merge into "Other groups" (2) which is still < 5 → hidden
      expect(get("location", "Tiny Inn")).toBeUndefined();
      expect(get("location", "Other groups")).toMatchObject({ invited: null, completed: null, suppressed: true });
      expect(get("workplace", "field")).toMatchObject({ invited: 7, completed: 2 });

      await asUser(tx, w.users.orgAdminB1);
      await expectDenied(tx, "select * from public.assessment_progress($1)", [id]);
      await asUser(tx, w.users.assocAdminA);
      await expectDenied(tx, "select * from public.assessment_progress($1)", [id]);
    }));
});

describe("roster freeze while live", () => {
  it("point people can only change report access while the survey is open", () =>
    withRollback(async (tx) => {
      const w = await buildWorld(tx);
      await liveSurvey(tx, w, [{ location: "HQ", field: false, status: "sent" }]);
      await asUser(tx, w.users.orgAdminA1);
      const [p] = await rows<{ id: string }>(tx, "select id from public.people where organization_id = $1", [w.orgA1]);
      await expectDenied(tx, "insert into public.people (organization_id, full_name, title, email, role_level, is_field) values ($1,'X','Y','late@test.invalid','manager',false)", [w.orgA1]);
      await expectDenied(tx, "update public.people set title = 'Changed' where id = $1", [p.id]);
      await expectDenied(tx, "delete from public.people where id = $1", [p.id]);
      await tx.query("update public.people set can_view_report = true where id = $1", [p.id]);

      await asUser(tx, w.users.superAdmin);
      await tx.query("update public.people set title = 'Fixed by admin' where id = $1", [p.id]);
    }));
});
