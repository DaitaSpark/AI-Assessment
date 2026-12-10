/**
 * End-to-end smoke test against a running dev server (npm run dev).
 * Signs in as each demo user (admin-generated magic link, verified with the
 * same cookie format @supabase/ssr uses), then requests pages and checks
 * status codes / redirects / visible text.
 *
 *   npx tsx scripts/dev/smoke.mts [baseUrl]
 */
import { config } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";

config({ path: ".env.local", quiet: true });
const BASE = process.argv[2] ?? "http://localhost:3000";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const admin = createClient(url, process.env.SUPABASE_SECRET_KEY!, {
  auth: { autoRefreshToken: false, persistSession: false },
});

export async function sessionCookieFor(email: string): Promise<string> {
  const jar = new Map<string, string>();
  const ssr = createServerClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (cookies) => cookies.forEach(({ name, value }) => (value ? jar.set(name, value) : jar.delete(name))),
    },
  });
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error) throw error;
  const { error: vErr } = await ssr.auth.verifyOtp({ type: "email", token_hash: data.properties.hashed_token });
  if (vErr) throw vErr;
  return [...jar].map(([n, v]) => `${n}=${v}`).join("; ");
}

type Check = { path: string; expect: number | `redirect:${string}`; contains?: string };

let failures = 0;
export async function check(label: string, cookie: string | null, c: Check) {
  const res = await fetch(`${BASE}${c.path}`, {
    headers: cookie ? { cookie } : {},
    redirect: "manual",
  });
  let ok: boolean;
  let detail = `${res.status}`;
  if (typeof c.expect === "number") {
    ok = res.status === c.expect;
  } else {
    const loc = res.headers.get("location") ?? "";
    detail += ` -> ${loc}`;
    ok = res.status >= 300 && res.status < 400 && new URL(loc, BASE).pathname === c.expect.slice(9);
  }
  if (ok && c.contains) {
    const body = await res.text();
    ok = body.includes(c.contains);
    if (!ok) detail += ` (missing "${c.contains}")`;
  }
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  [${label}] ${c.path}  ${detail}`);
}

const plan: Record<string, { email: string | null; checks: Check[] }> = {
  anonymous: {
    email: null,
    checks: [
      { path: "/", expect: 200, contains: "AI Leadership Assessment" },
      { path: "/login", expect: 200, contains: "Sign in" },
      { path: "/admin", expect: "redirect:/login" },
      { path: "/org", expect: "redirect:/login" },
      { path: "/association", expect: "redirect:/login" },
    ],
  },
  superAdmin: {
    email: "jeff.eckard@daitaspark.com",
    checks: [
      { path: "/", expect: "redirect:/admin" },
      { path: "/admin", expect: 200, contains: "Welcome" },
      { path: "/admin/associations", expect: 200, contains: "IHG Owners Association" },
      { path: "/admin/organizations", expect: 200, contains: "Richardson Management Group" },
      { path: "/admin/users", expect: 200, contains: "tom.stevens@rmg.com" },
      { path: "/admin/audit", expect: 200, contains: "Audit log" },
      { path: "/org", expect: "redirect:/no-access" },
    ],
  },
  associationAdmin: {
    email: "association.admin@ihgoa.example.com",
    checks: [
      { path: "/", expect: "redirect:/association" },
      { path: "/association", expect: 200, contains: "IHG Owners Association" },
      { path: "/admin", expect: "redirect:/no-access" },
      { path: "/org", expect: "redirect:/no-access" },
    ],
  },
  pointPerson: {
    email: "tom.stevens@rmg.com",
    checks: [
      { path: "/", expect: "redirect:/org" },
      { path: "/org", expect: 200, contains: "Richardson Management Group" },
      { path: "/admin", expect: "redirect:/no-access" },
      { path: "/association", expect: "redirect:/no-access" },
    ],
  },
  reportViewer: {
    email: "dana.richardson@rmg.com",
    checks: [
      { path: "/", expect: "redirect:/org" },
      { path: "/org", expect: 200, contains: "Report Viewer" },
      { path: "/admin", expect: "redirect:/no-access" },
    ],
  },
};

export async function runPlan(p: typeof plan) {
  for (const [label, { email, checks }] of Object.entries(p)) {
    const cookie = email ? await sessionCookieFor(email) : null;
    for (const c of checks) await check(label, cookie, c);
  }
}

const only = process.argv[3];
await runPlan(only ? { [only]: plan[only] } : plan);
console.log(failures ? `\n${failures} FAILED` : "\nAll smoke checks passed.");
process.exit(failures ? 1 : 0);
