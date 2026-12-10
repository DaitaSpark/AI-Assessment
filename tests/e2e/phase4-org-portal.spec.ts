import { test, expect } from "@playwright/test";
import { DEMO, deleteUserByEmail, expectStatus, loginAs, open, sql } from "./helpers";

const run = Date.now().toString(36);
const mail = (who: string) => `${who}-${run}@e2e-roster.invalid`;

async function rmgId() {
  const [o] = await sql<{ id: string }>("select id from public.organizations where name = 'Richardson Management Group'");
  return o.id;
}

async function cleanup() {
  // Auth users are created for report viewers (even ones later removed from the roster).
  const created = await sql<{ email: string }>("select email from public.profiles where email like $1", [`%-${run}@e2e-roster.invalid`]);
  await sql("delete from public.people where email like $1", [`%-${run}@e2e-roster.invalid`]);
  for (const c of created) await deleteUserByEmail(c.email);
  await sql("delete from public.assessments where organization_id = $1", [await rmgId()]);
}

test.beforeAll(async () => {
  await sql("delete from public.assessments where organization_id = $1", [await rmgId()]);
});
test.afterAll(cleanup);

const day = 86_400_000;
const ymd = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(d);

test("point person adds, flags and removes people; coverage updates", async ({ page }) => {
  await loginAs(page, DEMO.pointPerson);
  await open(page, "/org/roster");
  await expect(page.getByRole("heading", { name: "Roster", level: 1 })).toBeVisible();
  await expect(page.getByText("Representation coverage")).toBeVisible();
  await expect(page.getByText("Dana Richardson", { exact: true })).toBeVisible();

  const email = mail("rosa");
  await page.getByRole("button", { name: "Add person" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Full name").fill("Rosa Diaz");
  await sheet.getByLabel("Title / role").fill("Housekeeping Lead");
  await sheet.getByLabel("Email").fill(email);
  await sheet.getByLabel("Location / property").fill("Crowne Plaza Charlotte");
  await sheet.getByText("Field / property", { exact: true }).click();
  await sheet.getByText("Frontline", { exact: true }).click();
  await sheet.getByRole("switch", { name: "Can view final report" }).click();
  await sheet.getByRole("button", { name: "Add to roster" }).click();
  await expect(page.getByText("Added Rosa Diaz to the roster.")).toBeVisible();
  await expect(page.getByText("Rosa Diaz", { exact: true })).toBeVisible();

  const [p] = await sql<{ id: string; is_field: boolean; role_level: string; user_id: string | null }>(
    "select id, is_field, role_level, user_id from public.people where email = $1",
    [email],
  );
  expect(p).toMatchObject({ is_field: true, role_level: "frontline" });
  expect(p.user_id).not.toBeNull();
  const viewerCount = async () =>
    (await sql("select 1 from public.memberships m join public.people p on p.user_id = m.user_id and p.organization_id = m.organization_id where p.email = $1 and m.role = 'report_viewer'", [email])).length;
  expect(await viewerCount()).toBe(1);

  // Turn report access off from the table.
  await page.getByRole("switch", { name: "Rosa Diaz can view final report" }).click();
  await expect(page.getByText("Rosa Diaz can no longer view the report.")).toBeVisible();
  await expect.poll(viewerCount).toBe(0);

  // Validation: duplicate email
  await page.getByRole("button", { name: "Add person" }).click();
  await sheet.getByLabel("Full name").fill("Rosa Again");
  await sheet.getByLabel("Title / role").fill("Lead");
  await sheet.getByLabel("Email").fill(email.toUpperCase());
  await sheet.getByText("Corporate", { exact: true }).click();
  await sheet.getByText("Manager", { exact: true }).click();
  await sheet.getByRole("button", { name: "Add to roster" }).click();
  await expect(sheet.getByText("Someone with this email is already on the roster.")).toBeVisible();
  await page.keyboard.press("Escape");

  // Remove
  await page.getByRole("checkbox", { name: "Select Rosa Diaz" }).check();
  await page.getByRole("button", { name: "Remove 1" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove" }).click();
  await expect(page.getByText("Removed 1 person.")).toBeVisible();
  await expect(page.getByText("Rosa Diaz", { exact: true })).toHaveCount(0);
});

test("point person imports a roster spreadsheet with mapping, validation and duplicate detection", async ({ page }) => {
  await loginAs(page, DEMO.pointPerson);
  await open(page, "/org/roster/upload");
  const csv = [
    "First Name,Last Name,Job Title,E-mail,Level,Property,Corporate/Field",
    `Ava,Stone,Night Auditor,${mail("ava")},Front line,Holiday Inn Express Savannah,Property`,
    `Noah,Reed,Regional Director,${mail("noah")},Director,Corporate HQ (Atlanta),HQ`,
    `Bad,Row,Cook,not-an-email,Staff,Crowne Plaza Charlotte,Field`,
    `Lia,Park,Chef,${mail("lia")},,Crowne Plaza Charlotte,`,
    `Dana,Richardson,CEO,dana.richardson@rmg.com,Executive,Corporate HQ (Atlanta),Corporate`,
  ].join("\n");
  await page.getByLabel("Roster spreadsheet (.csv, .xlsx, .xls)").setInputFiles({ name: "roster.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });

  await expect(page.getByText("roster.csv: 5 rows")).toBeVisible();
  await expect(page.getByLabel("Email *")).toHaveValue("E-mail");
  // Lia has blank level and corporate/field: needs defaults.
  await expect(page.getByText("3 ready to import · 2 with problems")).toBeVisible();
  await page.getByRole("radiogroup", { name: /Role level when/ }).getByText("Frontline").click();
  await page.getByRole("radiogroup", { name: /Corporate or field when/ }).getByText("Field / property").click();
  await expect(page.getByText("4 ready to import · 1 with problems")).toBeVisible();
  await expect(page.getByText(/Row 4:.*valid email/)).toBeVisible();

  await page.getByRole("button", { name: "Import 4 people" }).click();
  await page.waitForURL("**/org/roster");
  await expect(page.getByText(/3 added, 0 updated, 1 skipped/)).toBeVisible();

  const rows = await sql<{ email: string; role_level: string; is_field: boolean }>(
    "select email, role_level, is_field from public.people where email like $1 order by email",
    [`%-${run}@e2e-roster.invalid`],
  );
  expect(rows).toEqual([
    { email: mail("ava"), role_level: "frontline", is_field: true },
    { email: mail("lia"), role_level: "frontline", is_field: true },
    { email: mail("noah"), role_level: "senior_leader", is_field: false },
  ]);
});

test("survey window goes to the launch queue and a super admin approves it", async ({ page }) => {
  await loginAs(page, DEMO.pointPerson);
  await open(page, "/org/schedule");
  const start = ymd(new Date(Date.now() + 10 * day));
  const end = ymd(new Date(Date.now() + 24 * day));
  await page.getByLabel("Survey opens").fill(start);
  await page.getByLabel("Survey closes").fill(end);
  await page.getByRole("button", { name: /Send (new )?dates for approval/ }).click();
  await expectStatus(page, "sent to our team for approval");

  const [a] = await sql<{ id: string; approval_status: string; rule_check: { checks: unknown[] } }>(
    "select id, approval_status, rule_check from public.assessments where organization_id = $1 and status <> 'cancelled'",
    [await rmgId()],
  );
  expect(a.approval_status).toBe("pending_review");
  expect(a.rule_check.checks).toHaveLength(4);
  expect((await sql("select 1 from public.email_outbox where template = 'admin_launch_review_needed' and html like '%' || $1 || '%'", [a.id])).length).toBeGreaterThan(0);

  await loginAs(page, DEMO.superAdmin);
  await open(page, "/admin/launches");
  await page.getByRole("link", { name: "Richardson Management Group" }).click();
  await expect(page.getByText("Auto-approval rules")).toBeVisible();
  await page.getByRole("button", { name: "Approve launch" }).click();
  await expect(page.getByText("Reviewed")).toBeVisible();

  const [after] = await sql<{ approval_status: string; status: string }>("select approval_status, status from public.assessments where id = $1", [a.id]);
  expect(after).toEqual({ approval_status: "approved", status: "scheduled" });
  expect((await sql("select 1 from public.email_outbox where template = 'launch_approved' and to_email = $1 and created_at > now() - interval '5 minutes'", [DEMO.pointPerson])).length).toBeGreaterThan(0);

  await loginAs(page, DEMO.pointPerson);
  await open(page, "/org");
  await expect(page.getByRole("main").getByText("Approved", { exact: true }).first()).toBeVisible();
});

test("report viewers see the portal but not the roster or schedule", async ({ page }) => {
  await loginAs(page, DEMO.reportViewer);
  await open(page, "/org");
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Roster" })).toHaveCount(0);
  await open(page, "/org/roster");
  await expect(page).toHaveURL(/\/org$/);
  await open(page, "/org/schedule");
  await expect(page).toHaveURL(/\/org$/);
});
