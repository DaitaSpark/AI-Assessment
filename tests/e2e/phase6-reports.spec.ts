import { test, expect } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { DEMO, expectStatus, loginAs, open, sql } from "./helpers";

async function rmgId() {
  const [o] = await sql<{ id: string }>("select id from public.organizations where name = 'Richardson Management Group'");
  return o.id;
}
async function reset() {
  const org = await rmgId();
  await sql("delete from public.assessments where organization_id = $1", [org]);
  await sql("update public.people set status = 'not_invited' where organization_id = $1", [org]);
  await sql("update public.organizations set payment_status = 'not_required' where id = $1", [org]);
}
test.beforeAll(reset);
test.afterAll(reset);

test("closing a survey drafts a report; release waits for payment; viewers read it", async ({ page }) => {
  const org = await rmgId();
  const startedAt = new Date().toISOString();
  const [a] = await sql<{ id: string }>(
    `insert into public.assessments (organization_id, proposed_start, proposed_end, approval_status, status, launched_at)
     values ($1, now() - interval '14 days', now() + interval '1 day', 'approved', 'live', now() - interval '14 days') returning id`,
    [org],
  );
  const people = await sql<{ id: string; role_level: string; is_field: boolean; location: string }>(
    "select id, role_level, is_field, location from public.people where organization_id = $1 and is_participant order by email",
    [org],
  );
  for (const [i, p] of people.entries()) {
    const done = i < 8;
    await sql(
      `insert into public.survey_invitations (assessment_id, organization_id, person_id, token, status, expires_at, completed_at)
       values ($1, $2, $3, $4, $5::public.invitation_status, now() + interval '1 day', case when $6 then now() end)`,
      [a.id, org, p.id, randomBytes(32).toString("base64url"), done ? "completed" : "sent", done],
    );
    if (done) {
      const v = 2 + (i % 4);
      await sql(
        `insert into public.survey_responses (assessment_id, organization_id, respondent_key, instrument_version, answers, role_level, is_field, location, completed_at)
         values ($1, $2, $3, 'placeholder-v1', $4, $5, $6, $7, now())`,
        [a.id, org, `e2e-${i}`, JSON.stringify({ q1: v, q2: v, q3: v, q4: v, q5: "weekly", q6: v, q7: `Comment number ${i}` }), p.role_level, p.is_field, p.location],
      );
    }
  }
  await sql("update public.organizations set payment_status = 'invoice_sent' where id = $1", [org]);

  // Super admin closes the survey → draft report generated automatically.
  await loginAs(page, DEMO.superAdmin);
  await open(page, `/admin/launches/${a.id}`);
  await page.getByRole("button", { name: "Close survey now" }).click();
  await page.getByRole("link", { name: /Review draft report/ }).click();
  await page.waitForLoadState("networkidle");
  await expect(page.getByText("Overall score")).toBeVisible();
  await expect(page.getByText(/8\s*\/\s*1\d/).first()).toBeVisible();
  await expect(page.getByText(/Release is blocked: payment is invoice sent/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Release to organization" })).toBeDisabled();

  // Report viewer can't see a draft.
  const [r] = await sql<{ id: string; status: string }>("select id, status from public.reports where assessment_id = $1", [a.id]);
  expect(r.status).toBe("draft");

  await page.getByLabel("Executive summary").fill("Richardson has strong leadership interest in AI; field teams need more support.");
  await page.getByLabel("Recommendations").fill("1. Launch an AI champions network at each property.");
  await page.getByRole("button", { name: "Save" }).click();
  await expectStatus(page, "Saved.");

  // Payment settled → release.
  await sql("update public.organizations set payment_status = 'paid' where id = $1", [org]);
  await open(page, `/admin/reports/${r.id}`);
  await page.getByRole("button", { name: "Release to organization" }).click();
  await expect(page.getByRole("button", { name: "Withdraw report" })).toBeVisible();
  const [released] = await sql<{ status: string }>("select status from public.reports where id = $1", [r.id]);
  expect(released.status).toBe("released");
  expect((await sql("select 1 from public.email_outbox where template = 'report_released' and to_email = $1 and created_at > $2", [DEMO.reportViewer, startedAt])).length).toBe(1);

  // Report viewer reads it; comments stay hidden unless the consultant includes them.
  await loginAs(page, DEMO.reportViewer);
  await open(page, "/org/report");
  await expect(page.getByRole("heading", { name: /assessment report/ })).toBeVisible();
  await expect(page.getByText("field teams need more support")).toBeVisible();
  await expect(page.getByText("Launch an AI champions network")).toBeVisible();
  await expect(page.getByText("Comment number 1")).toHaveCount(0);
  await open(page, "/org");
  await expect(page.getByText("Ready to read")).toBeVisible();

  // Association admins never see an organization's report.
  await loginAs(page, DEMO.associationAdmin);
  await open(page, "/org/report");
  await expect(page).not.toHaveURL(/\/org\/report/);
});
