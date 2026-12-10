import { test, expect } from "@playwright/test";
import { DEMO, expectStatus, loginAs, open, sql } from "./helpers";

const run = Date.now().toString(36);
const orgName = (i: number) => `E2E Aggregate Org ${i} ${run}`;

async function ihg() {
  const [a] = await sql<{ id: string }>("select id from public.associations where slug = 'ihg-oa'");
  return a.id;
}

async function cleanup() {
  await sql("delete from public.organizations where name like $1", [`E2E Aggregate Org % ${run}`]);
  await sql("delete from public.association_aggregates where association_id = $1", [await ihg()]);
}
test.afterAll(cleanup);

/** n organizations in IHG OA with a closed survey, 6 responses each, and a released report. */
async function seedOrgs(n: number) {
  const assoc = await ihg();
  for (let i = 1; i <= n; i++) {
    const [o] = await sql<{ id: string }>("insert into public.organizations (association_id, name) values ($1, $2) returning id", [assoc, orgName(i)]);
    const [a] = await sql<{ id: string }>(
      `insert into public.assessments (organization_id, proposed_start, proposed_end, approval_status, status, closed_at)
       values ($1, now() - interval '20 days', now() - interval '2 days', 'approved', 'closed', now() - interval '2 days') returning id`,
      [o.id],
    );
    for (let j = 0; j < 6; j++) {
      const v = 1 + ((i + j) % 5);
      await sql(
        `insert into public.survey_responses (assessment_id, organization_id, respondent_key, instrument_version, answers, role_level, is_field, completed_at)
         values ($1, $2, $3, 'placeholder-v1', $4, $5, $6, now())`,
        [a.id, o.id, `agg-${i}-${j}`, JSON.stringify({ q1: v, q2: v, q3: v, q4: v, q5: "daily", q6: v }), j < 3 ? "manager" : "frontline", j % 2 === 0],
      );
    }
    await sql(
      "insert into public.reports (assessment_id, organization_id, status, methodology_version, content, released_at) values ($1, $2, 'released', 'placeholder-0', '{}', now())",
      [a.id, o.id],
    );
  }
}

test("aggregate results stay hidden below 5 organizations, then appear without naming any organization", async ({ page }) => {
  await cleanup();
  await seedOrgs(4);
  await loginAs(page, DEMO.superAdmin);
  const assoc = await ihg();
  await open(page, `/admin/associations/${assoc}/results`);
  await page.getByRole("button", { name: "Recompute now" }).click();
  await expectStatus(page, /Recomputed from 4 organizations/);
  await expect(page.getByText(/Hidden from association admins until 5/)).toBeVisible();

  await loginAs(page, DEMO.associationAdmin);
  await open(page, "/association/results");
  await expect(page.getByText("Not enough organizations yet")).toBeVisible();

  // A fifth organization's report is released → visible to the association.
  const [o] = await sql<{ id: string }>("insert into public.organizations (association_id, name) values ($1, $2) returning id", [assoc, orgName(5)]);
  const [a] = await sql<{ id: string }>(
    "insert into public.assessments (organization_id, proposed_start, proposed_end, approval_status, status) values ($1, now() - interval '9 days', now() - interval '1 day', 'approved', 'closed') returning id",
    [o.id],
  );
  for (let j = 0; j < 6; j++) {
    await sql(
      `insert into public.survey_responses (assessment_id, organization_id, respondent_key, instrument_version, answers, role_level, is_field, completed_at)
       values ($1, $2, $3, 'placeholder-v1', '{"q1":3,"q2":3,"q3":3,"q4":3,"q5":"weekly","q6":3}', 'manager', true, now())`,
      [a.id, o.id, `agg-5-${j}`],
    );
  }
  await sql("insert into public.reports (assessment_id, organization_id, status, methodology_version, content, released_at) values ($1, $2, 'released', 'placeholder-0', '{}', now())", [a.id, o.id]);

  await loginAs(page, DEMO.superAdmin);
  await open(page, `/admin/associations/${assoc}/results`);
  await page.getByRole("button", { name: "Recompute now" }).click();
  await expectStatus(page, /Recomputed from 5 organizations \(30 respondents\)/);

  await loginAs(page, DEMO.associationAdmin);
  await open(page, "/association/results");
  await expect(page.getByText("Average by area")).toBeVisible();
  await expect(page.getByText("Organizations", { exact: true })).toBeVisible();
  await expect(page.getByText(/E2E Aggregate Org/)).toHaveCount(0);
  await expect(page.getByText(/people, 5 orgs/).first()).toBeVisible();

  await open(page, "/association");
  await expect(page.getByText("Reports delivered")).toBeVisible();
});
