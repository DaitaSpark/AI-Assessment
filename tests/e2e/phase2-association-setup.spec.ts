import { test, expect } from "@playwright/test";
import path from "node:path";
import { DEMO, deleteAssociation, deleteUserByEmail, expectStatus, loginAs, open, sql, uniq } from "./helpers";

const name = uniq("E2E Association");
const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
const inviteEmail = `e2e-assoc-admin-${Date.now()}@test.invalid`;

test.afterAll(async () => {
  await deleteAssociation(slug);
  await deleteUserByEmail(inviteEmail);
});

test("super admin sets up an association end to end", async ({ page }) => {
  await loginAs(page, DEMO.superAdmin);
  await expect(page).toHaveURL(/\/admin$/);

  // create
  await open(page, "/admin/associations/new");
  await page.getByLabel("Association name").fill(name);
  await page.getByLabel("Short name").fill("E2E");
  await page.getByRole("button", { name: "Create association" }).click();
  await page.waitForURL(/\/admin\/associations\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name })).toBeVisible();
  await expect(page.getByText(`/join/${slug}`)).toBeVisible();
  const base = new URL(page.url()).pathname;

  // edit branding + thresholds
  await page.getByLabel("Primary color").fill("#123456");
  await page.getByLabel("Landing headline").fill("Welcome E2E members");
  await page.getByLabel("Field representation warning (%)").fill("40");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expectStatus(page, "Saved.");
  const [assoc] = await sql<{ branding: { primaryColor: string }; settings: { minFieldShare: number } }>(
    "select branding, settings from public.associations where slug = $1",
    [slug],
  );
  expect(assoc.branding.primaryColor).toBe("#123456");
  expect(assoc.settings.minFieldShare).toBeCloseTo(0.4);

  // invalid color is rejected
  await page.getByLabel("Primary color").fill("blue");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Use a 6-digit hex color")).toBeVisible();

  // pricing tiers: defaults (50 free + unlimited) then add a paid capped tier in the middle
  await open(page, `${base}/tiers`);
  await expect(page.getByText("Enrollments #1–50 pay $0.00")).toBeVisible();
  await page.getByRole("button", { name: "Add tier" }).click();
  // new tier is unlimited at the end -> error about unreachable tiers
  await expect(page.getByText(/can never be reached/)).toBeVisible();
  const rows = page.locator("div.rounded-lg.border.bg-white");
  // make tier 2 capped at 100 for $1,500 and tier 3 unlimited $3,000
  await rows.nth(1).getByRole("checkbox", { name: "Unlimited" }).uncheck();
  await rows.nth(1).getByLabel("Organizations in tier").fill("100");
  await rows.nth(1).getByLabel("Price").fill("1500");
  await rows.nth(2).getByLabel("Price").fill("3000");
  await expect(page.getByText("Enrollments #51–150 pay $1,500.00")).toBeVisible();
  await expect(page.getByText("Enrollments #151 onward pay $3,000.00")).toBeVisible();
  await page.getByRole("button", { name: "Save tiers" }).click();
  await expectStatus(page, "Pricing tiers saved.");
  const tiers = await sql<{ label: string; max_orgs: number | null; price_cents: number }>(
    `select label, max_orgs, price_cents from public.pricing_tiers t join public.associations a on a.id = t.association_id
     where a.slug = $1 order by sort_order`,
    [slug],
  );
  expect(tiers.map((t) => [t.max_orgs, t.price_cents])).toEqual([[50, 0], [100, 150000], [null, 300000]]);

  // member database upload -> mapping -> import
  await open(page, `${base}/members`);
  await expect(page.getByText(/No member list yet/)).toBeVisible();
  await page.locator('input[type="file"][name="file"]').setInputFiles(path.resolve("supabase/seed-data/ihg-oa-members.csv"));
  await page.getByRole("button", { name: "Upload & map columns" }).click();
  await page.waitForURL(/\/members\/[0-9a-f-]{36}$/);
  await expect(page.getByLabel("Organization name *")).toHaveValue("Member Name");
  await expect(page.getByLabel("Member ID")).toHaveValue("Member #");
  await page.getByRole("button", { name: "Import members" }).click();
  await page.waitForURL(/\/members\?imported=31/);
  await expect(page.getByText("Imported 31 members")).toBeVisible();
  await page.getByPlaceholder("Search name, member ID or domain").fill("keystone");
  await page.getByPlaceholder("Search name, member ID or domain").press("Enter");
  await expect(page.getByRole("cell", { name: "Keystone Lodging, L.L.C." })).toBeVisible();
  const [m] = await sql<{ normalized_name: string; email_domain: string }>(
    `select normalized_name, email_domain from public.association_members am join public.associations a on a.id = am.association_id
     where a.slug = $1 and am.member_id = 'ihgoa-10015'`,
    [slug],
  );
  expect(m).toEqual({ normalized_name: "keystone lodging", email_domain: "keystonelodging.example" });

  // re-import supersedes the previous list
  await page.locator('input[type="file"][name="file"]').setInputFiles(path.resolve("supabase/seed-data/ihg-oa-members.csv"));
  await page.getByRole("button", { name: "Upload & map columns" }).click();
  await page.waitForURL(/\/members\/[0-9a-f-]{36}$/);
  await page.getByRole("button", { name: "Import members" }).click();
  await page.waitForURL(/imported=31/);
  const statuses = await sql<{ status: string }>(
    `select i.status from public.association_member_imports i join public.associations a on a.id = i.association_id
     where a.slug = $1 order by i.created_at`,
    [slug],
  );
  expect(statuses.map((s) => s.status)).toEqual(["superseded", "completed"]);

  // invite an association admin
  await open(page, `${base}/admins`);
  await page.getByLabel("Full name").fill("Erin Example");
  await page.getByLabel("Email").fill(inviteEmail);
  await page.getByRole("button", { name: "Invite admin" }).click();
  await expectStatus(page, /now has association admin access/);
  await expect(page.getByText(inviteEmail)).toBeVisible();
  await expect(page.getByText("Has not signed in yet")).toBeVisible();

  // invite is recorded in the outbox (suppressed: no provider / safe mode)
  await open(page, "/admin/emails");
  const row = page.getByRole("row").filter({ hasText: inviteEmail });
  await expect(row).toBeVisible();
  await expect(row.getByText("suppressed")).toBeVisible();

  // audit log captured the tier + association changes with the actor
  const audit = await sql<{ entity: string; action: string; actor_user_id: string | null }>(
    `select entity, action, actor_user_id from public.audit_log
     where association_id = (select id from public.associations where slug = $1)`,
    [slug],
  );
  expect(audit.some((a) => a.entity === "pricing_tiers" && a.actor_user_id)).toBe(true);
  expect(audit.some((a) => a.action === "member_import.complete")).toBe(true);
});

test("association admin cannot reach the admin console", async ({ page }) => {
  await loginAs(page, DEMO.associationAdmin);
  await open(page, "/admin/associations");
  await expect(page).toHaveURL(/\/no-access$/);
});
