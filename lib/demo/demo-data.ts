/**
 * Fictitious seed data for local development (AGENTS.md §11).
 * Shared by scripts/seed.ts and the dev-only /dev/login page.
 * NOTE: rmg.com is a real-world domain. Demo users sign in via /dev/login
 * only; the email module must never deliver to demo addresses (see
 * lib/email safe-mode allowlist).
 */
export const DEMO_ASSOCIATION = {
  name: "IHG Owners Association",
  shortName: "IHG OA",
  slug: "ihg-oa",
  branding: {
    shortName: "IHG OA",
    primaryColor: "#1f3a68",
    accentColor: "#c8102e",
    landingHeadline: "AI Leadership Assessment for IHG OA members",
    landingBody:
      "As a member benefit, IHG OA has partnered with DAIta Spark to offer an AI Leadership Assessment for your organization.",
  },
} as const;

export const DEMO_ORGANIZATION = {
  name: "Richardson Management Group",
  memberRef: "IHGOA-10427",
} as const;

export type DemoUser = {
  email: string;
  fullName: string;
  title: string;
  description: string;
  role: "super_admin" | "association_admin" | "org_admin" | "report_viewer";
};

export const SUPER_ADMIN_EMAILS = ["jeff.eckard@daitaspark.com"] as const;

export const DEMO_USERS: DemoUser[] = [
  {
    email: "jeff.eckard@daitaspark.com",
    fullName: "Jeff Eckard",
    title: "DAIta Spark",
    description: "Super Admin — our consulting team",
    role: "super_admin",
  },
  {
    email: "association.admin@ihgoa.example.com",
    fullName: "Avery Lee",
    title: "Member Programs, IHG OA",
    description: "Association Admin — IHG OA staff",
    role: "association_admin",
  },
  {
    email: "tom.stevens@rmg.com",
    fullName: "Tom Stevens",
    title: "VP Operations, Richardson Management Group",
    description: "Point person (org admin) — Richardson Management Group",
    role: "org_admin",
  },
  {
    email: "dana.richardson@rmg.com",
    fullName: "Dana Richardson",
    title: "CEO, Richardson Management Group",
    description: "Report viewer — Richardson Management Group",
    role: "report_viewer",
  },
];
