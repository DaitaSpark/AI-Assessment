import { expect, type Page } from "@playwright/test";
import { config } from "dotenv";
import pg from "pg";
import { createClient } from "@supabase/supabase-js";

config({ path: ".env.local", quiet: true });

export const DEMO = {
  superAdmin: "jeff.eckard@daitaspark.com",
  associationAdmin: "association.admin@ihgoa.example.com",
  pointPerson: "tom.stevens@rmg.com",
  reportViewer: "dana.richardson@rmg.com",
} as const;

/** Sign in through the dev-only demo sign-in page. */
export async function loginAs(page: Page, email: string) {
  await page.context().clearCookies();
  await page.goto("/dev/login");
  await page.waitForLoadState("networkidle");
  const row = page.locator("form").filter({ hasText: email });
  await row.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/dev/login"));
}

export function uniq(prefix: string) {
  return `${prefix} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
}

export async function sql<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  const client = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL });
  await client.connect();
  try {
    return (await client.query(text, params)).rows as T[];
  } finally {
    await client.end();
  }
}

export function adminApi() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

/** Delete an e2e-created association and everything hanging off it. */
export async function deleteAssociation(slug: string) {
  await sql(
    `with a as (select id from public.associations where slug = $1)
     delete from public.organizations where association_id in (select id from a)`,
    [slug],
  ).catch(() => {});
  await sql("delete from public.associations where slug = $1", [slug]);
}

export async function deleteUserByEmail(email: string) {
  const rows = await sql<{ id: string }>("select id from public.profiles where email = $1", [email]);
  for (const r of rows) await adminApi().auth.admin.deleteUser(r.id);
}

export async function expectStatus(page: Page, text: string | RegExp) {
  await expect(page.getByRole("main").getByRole("status").filter({ hasText: text })).toBeVisible();
}

/** Navigate and wait until the client has hydrated (forms are interactive). */
export async function open(page: Page, url: string) {
  await page.goto(url);
  await page.waitForLoadState("networkidle");
}
