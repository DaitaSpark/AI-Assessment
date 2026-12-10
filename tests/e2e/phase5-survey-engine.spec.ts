import { test, expect, devices } from "@playwright/test";
import { config } from "dotenv";
import { DEMO, expectStatus, loginAs, open, sql } from "./helpers";

config({ path: ".env.local", quiet: true });

async function rmgId() {
  const [o] = await sql<{ id: string }>("select id from public.organizations where name = 'Richardson Management Group'");
  return o.id;
}

async function reset() {
  const org = await rmgId();
  await sql("delete from public.assessments where organization_id = $1", [org]);
  await sql("update public.people set status = 'not_invited' where organization_id = $1", [org]);
}

test.beforeAll(reset);
test.afterAll(reset);
test.describe.configure({ mode: "serial" });

let assessmentId = "";

test("approved survey starts, invites every participant, and shows progress", async ({ page }) => {
  const org = await rmgId();
  const [a] = await sql<{ id: string }>(
    `insert into public.assessments (organization_id, proposed_start, proposed_end, approval_status, status, submitted_at)
     values ($1, now() + interval '5 days', now() + interval '19 days', 'approved', 'scheduled', now()) returning id`,
    [org],
  );
  assessmentId = a.id;

  // A scheduled survey isn't open yet for participants.
  await loginAs(page, DEMO.superAdmin);
  await open(page, `/admin/launches/${assessmentId}`);
  await page.getByRole("button", { name: "Start survey now" }).click();
  await expectStatus(page, /Survey opened — \d+ invitations sent/);

  const [counts] = await sql<{ invitations: number; participants: number; emails: number }>(
    `select (select count(*)::int from public.survey_invitations where assessment_id = $1 and status = 'sent') as invitations,
            (select count(*)::int from public.people where organization_id = $2 and is_participant) as participants,
            (select count(*)::int from public.email_outbox where template = 'survey_invitation' and organization_id = $2 and created_at > now() - interval '5 minutes') as emails`,
    [assessmentId, org],
  );
  expect(counts.invitations).toBe(counts.participants);
  expect(counts.emails).toBeGreaterThanOrEqual(counts.participants);
  const [{ status }] = await sql<{ status: string }>("select status from public.people where email = $1", [DEMO.reportViewer]);
  expect(status).toBe("invited");
});

test.describe("participant on a phone", () => {
  test.use({ viewport: devices["iPhone 13"].viewport, userAgent: devices["iPhone 13"].userAgent, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });

  test("completes the survey one question at a time; answers are stored without identity", async ({ page }) => {
    const [{ token }] = await sql<{ token: string }>(
      "select i.token from public.survey_invitations i join public.people p on p.id = i.person_id where i.assessment_id = $1 and p.email = $2",
      [assessmentId, DEMO.reportViewer],
    );
    await open(page, `/s/${token}`);
    await expect(page.getByRole("heading", { name: /Hi Dana/ })).toBeVisible();
    await expect(page.getByText(/sample questions/)).toBeVisible();
    await page.getByRole("button", { name: "Start" }).click();

    // Required question: Next without an answer shows an error.
    await expect(page.getByText("1 of 7")).toBeVisible();
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("Please choose an answer");

    for (let i = 0; i < 4; i++) {
      await page.getByText("Agree", { exact: true }).click();
      await page.getByRole("button", { name: "Next", exact: true }).click();
      await expect(page.getByText(`${i + 2} of 7`)).toBeVisible();
    }
    // Resume: reload mid-way and continue where we left off.
    await page.reload();
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByText("5 of 7")).toBeVisible();
    await page.getByText("Weekly", { exact: true }).click();
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await page.getByText("Strongly agree", { exact: true }).click();
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await page.getByRole("textbox").fill("More training for property teams, please.");
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Ready to submit?" })).toBeVisible();
    await page.getByRole("button", { name: "Submit" }).click();
    await expect(page.getByRole("heading", { name: "Thank you!" })).toBeVisible();

    const [resp] = await sql<Record<string, unknown>>("select * from public.survey_responses where assessment_id = $1 and completed_at is not null", [assessmentId]);
    expect(resp.answers).toEqual({ q1: 4, q2: 4, q3: 4, q4: 4, q5: "weekly", q6: 5, q7: "More training for property teams, please." });
    expect(resp).toMatchObject({ role_level: "executive", is_field: false, location: "Corporate HQ (Atlanta)" });
    // No identity columns on responses
    expect(Object.keys(resp)).not.toContain("person_id");
    expect(JSON.stringify(resp)).not.toContain("dana");
    const [{ status }] = await sql<{ status: string }>("select status from public.people where email = $1", [DEMO.reportViewer]);
    expect(status).toBe("completed");

    // The link now shows the thank-you page.
    await open(page, `/s/${token}`);
    await expect(page.getByRole("heading", { name: "Thank you!" })).toBeVisible();
  });

  test("invalid links and opt-outs are handled", async ({ page }) => {
    await open(page, "/s/not-a-real-token");
    await expect(page.getByRole("heading", { name: "Link not recognized" })).toBeVisible();

    const [{ token }] = await sql<{ token: string }>(
      "select i.token from public.survey_invitations i join public.people p on p.id = i.person_id where i.assessment_id = $1 and p.email like 'ethan.brooks%'",
      [assessmentId],
    );
    await open(page, `/s/${token}`);
    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "I'd rather not take part" }).click();
    await expect(page.getByRole("heading", { name: "You've opted out" })).toBeVisible();
  });
});

test("reminders go out on schedule (once each) via the cron endpoint", async ({ request }) => {
  const unauthorized = await request.get("/api/cron/survey");
  expect(unauthorized.status()).toBe(401);

  // Pretend the survey launched 4 days ago → the day-3 reminder is due.
  await sql("update public.assessments set launched_at = now() - interval '4 days' where id = $1", [assessmentId]);
  const auth = { Authorization: `Bearer ${process.env.CRON_SECRET}` };
  const first = await (await request.get("/api/cron/survey", { headers: auth })).json();
  const second = await (await request.get("/api/cron/survey", { headers: auth })).json();
  const [{ pending }] = await sql<{ pending: number }>(
    "select count(*)::int as pending from public.survey_invitations where assessment_id = $1 and status in ('sent','opened','started')",
    [assessmentId],
  );
  expect(first.remindersSent).toBe(pending);
  expect(second.remindersSent).toBe(0);
  const [{ completedReminded }] = await sql<{ completedReminded: number }>(
    "select count(*)::int as \"completedReminded\" from public.survey_invitations where assessment_id = $1 and status in ('completed','opted_out') and reminder_count > 0",
    [assessmentId],
  );
  expect(completedReminded).toBe(0);
});

test("point person sees progress with small groups protected; survey closes", async ({ page }) => {
  await loginAs(page, DEMO.pointPerson);
  await open(page, "/org/progress");
  await expect(page.getByText("Response rate")).toBeVisible();
  await expect(page.getByText(/^1 of 1[0-9]$/)).toBeVisible();
  // Locations with fewer than 5 people are combined; no small location is named.
  await expect(page.getByText("Other groups").first()).toBeVisible();
  await expect(page.getByText("Holiday Inn Express Savannah")).toHaveCount(0);
  await expect(page.getByText(/groups smaller than 5 are combined/).first()).toBeVisible();

  await loginAs(page, DEMO.superAdmin);
  await open(page, `/admin/launches/${assessmentId}`);
  await page.getByRole("button", { name: "Close survey now" }).click();
  await expect(page.getByText(/· closed /)).toBeVisible();
  const [a] = await sql<{ status: string }>("select status from public.assessments where id = $1", [assessmentId]);
  expect(a.status).toBe("closed");
});
