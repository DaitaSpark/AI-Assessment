import { test, expect, type Page } from "@playwright/test";
import { DEMO, deleteAssociation, deleteUserByEmail, expectStatus, loginAs, open, sql, uniq } from "./helpers";

const run = Date.now().toString(36);
const created = { orgNames: [] as string[], emails: [] as string[], slugs: [] as string[] };

async function cleanupOrgs() {
  for (const name of created.orgNames) {
    await sql("delete from public.organizations where name = $1", [name]);
  }
  await sql("delete from public.signups where submitter_email like $1", [`%-${run}.invalid`]);
  for (const e of created.emails) await deleteUserByEmail(e);
  for (const s of created.slugs) await deleteAssociation(s);
}
test.afterAll(cleanupOrgs);
// All E2E sign-ups come from localhost, so clear earlier test rows out of the per-IP rate-limit window.
test.beforeAll(async () => {
  await sql("update public.signups set ip_hash = null where submitter_email like '%.invalid'");
});

async function fillJoin(page: Page, p: { org: string; memberId?: string; name: string; email: string; pointPerson?: { name: string; email: string } }) {
  await page.getByLabel("Organization name").fill(p.org);
  if (p.memberId) await page.getByLabel("Member ID (optional)").fill(p.memberId);
  await page.getByLabel("Your name").fill(p.name);
  await page.getByLabel("Your title").fill("Director");
  await page.getByLabel("Your work email").fill(p.email);
  if (p.pointPerson) {
    await page.getByLabel("I'll be the point person").uncheck();
    await page.getByLabel("Point person's name").fill(p.pointPerson.name);
    await page.getByLabel("Point person's work email").fill(p.pointPerson.email);
  }
  await page.getByRole("button", { name: "Sign up" }).click();
}

// Each org gets its own email domain: duplicate detection matches on domain.
const email = (who: string) => `${who}@${who.split("-")[0]}-${run}.invalid`;

test("matched member enrolls instantly at the right tier and the point person is invited", async ({ page }) => {
  await open(page, "/join/ihg-oa");
  await expect(page.getByRole("heading", { name: /IHG OA members|AI Leadership Assessment/ }).first()).toBeVisible();
  const pp = email("summit-pp");
  created.orgNames.push("Summit Hotel Partners, Inc");
  created.emails.push(pp);
  await fillJoin(page, {
    org: "Summit Hotel Partners, Inc",
    memberId: "IHGOA-10002",
    name: "James Lee",
    email: email("summit-sub"),
    pointPerson: { name: "Jordan Point", email: pp },
  });
  await expect(page.getByRole("main").getByRole("status")).toContainText("You're enrolled!");

  const [org] = await sql<{ enrollment_seq: number; payment_status: string; status: string; tier: string }>(
    `select o.enrollment_seq, o.payment_status, o.status, t.label as tier from public.organizations o
     join public.pricing_tiers t on t.id = o.tier_id where o.name = 'Summit Hotel Partners, Inc'`,
  );
  expect(org).toMatchObject({ payment_status: "not_required", status: "active", tier: "Founding members" });
  expect(org.enrollment_seq).toBeGreaterThan(1);

  const access = await sql(
    `select m.role from public.memberships m join public.profiles p on p.id = m.user_id where p.email = $1`,
    [pp],
  );
  expect(access).toEqual([{ role: "org_admin" }]);
  const mails = await sql<{ template: string; to_email: string }>(
    "select template, to_email from public.email_outbox where to_email in ($1, $2) order by created_at",
    [pp, email("summit-sub")],
  );
  expect(mails.map((m) => m.template).sort()).toEqual(["point_person_invite", "signup_enrolled_submitter"]);
});

test("an already-enrolled organization is told to contact its point person", async ({ page }) => {
  await open(page, "/join/ihg-oa");
  await fillJoin(page, { org: "Richardson Management Group, LLC", name: "Casey New", email: email("rmg-dup") });
  await expect(page.getByRole("main").getByRole("status")).toContainText("already enrolled");
  await expect(page.getByRole("main").getByRole("status")).toContainText("Tom Stevens");
  const n = await sql("select 1 from public.organizations where normalized_name = 'richardson management'");
  expect(n).toHaveLength(1);
});

test("unknown organization goes to the exception queue and can be rejected with a templated email", async ({ page }) => {
  const org = uniq("Nowhere Hotels");
  await open(page, "/join/ihg-oa");
  await fillJoin(page, { org, name: "Uma Known", email: email("unknown") });
  await expect(page.getByRole("main").getByRole("status")).toContainText("we received your sign-up");

  await loginAs(page, DEMO.superAdmin);
  await open(page, "/admin/signups");
  await page.getByRole("link", { name: org }).click();
  await expect(page.getByText("Membership verification: Not found")).toBeVisible();
  await page.getByLabel("Reject with reason").selectOption("not_a_member");
  await page.getByLabel(/Additional note/).fill("Please have your association contact us.");
  await page.getByRole("button", { name: "Reject & email applicant" }).click();
  await expect(page.getByText(/Decided: Rejected/)).toBeVisible();

  const [mail] = await sql<{ template: string; text_body: string }>(
    "select template, text_body from public.email_outbox where to_email = $1 and template = 'signup_rejected'",
    [email("unknown")],
  );
  expect(mail.text_body).toContain("current member of IHG Owners Association");
  expect(mail.text_body).toContain("Please have your association contact us.");
});

test("a fuzzy match is reviewed and approved by the association admin", async ({ page }) => {
  const org = "Blue Ridge Lodgings Grp";
  created.orgNames.push(org);
  created.emails.push(email("blueridge"));
  await open(page, "/join/ihg-oa");
  await fillJoin(page, { org, name: "Anita Patel", email: email("blueridge") });
  await expect(page.getByRole("main").getByRole("status")).toContainText("we received your sign-up");

  await loginAs(page, DEMO.associationAdmin);
  await open(page, "/association/signups");
  await page.getByRole("link", { name: org }).click();
  await expect(page.getByText("Membership verification: Possible match")).toBeVisible();
  await expect(page.getByText("Blue Ridge Lodging Group")).toBeVisible();
  await page.getByRole("button", { name: "Approve membership & enroll" }).click();
  await expect(page.getByText("Decided: Approved")).toBeVisible();

  const [s] = await sql<{ review_status: string; reviewer: string }>(
    `select s.review_status, p.email as reviewer from public.signups s join public.profiles p on p.id = s.reviewed_by where s.org_name = $1`,
    [org],
  );
  expect(s).toEqual({ review_status: "approved", reviewer: DEMO.associationAdmin });
});

test("paid tier holds enrollment until a super admin marks it paid", async ({ page }) => {
  // A dedicated association whose only tier is paid.
  const slug = `e2e-paid-${run}`;
  created.slugs.push(slug);
  const [assoc] = await sql<{ id: string }>("insert into public.associations (name, slug) values ('E2E Paid Assoc', $1) returning id", [slug]);
  await sql("insert into public.pricing_tiers (association_id, sort_order, label, max_orgs, price_cents) values ($1, 1, 'Standard', null, 250000)", [assoc.id]);
  const [imp] = await sql<{ id: string }>(
    "insert into public.association_member_imports (association_id, file_name, storage_path, status) values ($1, 'x.csv', 'x', 'completed') returning id",
    [assoc.id],
  );
  await sql(
    "insert into public.association_members (association_id, import_id, org_name, normalized_name) values ($1, $2, 'Paying Hotels LLC', 'paying hotels')",
    [assoc.id, imp.id],
  );

  const pp = email("paid-pp");
  created.emails.push(pp);
  await open(page, `/join/${slug}`);
  await fillJoin(page, { org: "Paying Hotels", name: "Pat Payer", email: pp });
  await expect(page.getByRole("main").getByRole("status")).toContainText("$2,500.00");

  const [org] = await sql<{ id: string; status: string; payment_status: string }>(
    "select id, status, payment_status from public.organizations where association_id = $1",
    [assoc.id],
  );
  expect(org).toMatchObject({ status: "awaiting_payment", payment_status: "awaiting_approval" });
  expect(await sql("select 1 from public.memberships where organization_id = $1", [org.id])).toHaveLength(0);

  await loginAs(page, DEMO.superAdmin);
  await open(page, "/admin/organizations?view=payments");
  await page.getByRole("link", { name: "Paying Hotels" }).click();
  await page.getByLabel("Payment status").selectOption("invoice_sent");
  await page.getByLabel("Method").selectOption("invoice");
  await page.getByLabel("Invoice number").fill("INV-E2E-1");
  await page.getByRole("button", { name: "Save payment" }).click();
  await expectStatus(page, "Payment details saved.");
  await page.reload();
  await page.getByLabel("Payment status").selectOption("paid");
  await page.getByRole("button", { name: "Save payment" }).click();
  await expectStatus(page, /hold is released/);

  const [after] = await sql<{ status: string; payment_status: string; invoice_number: string }>(
    "select status, payment_status, invoice_number from public.organizations where id = $1",
    [org.id],
  );
  expect(after).toEqual({ status: "active", payment_status: "paid", invoice_number: "INV-E2E-1" });
  expect(await sql("select role from public.memberships where organization_id = $1", [org.id])).toEqual([{ role: "org_admin" }]);
  await page.reload();
  await expect(page.getByText("Paid →").or(page.getByText("payment_status: invoice_sent → paid"))).toBeVisible();
});
