/**
 * Centralized environment access. Public values are inlined by Next.js at
 * build time; server secrets are read lazily so a missing secret fails loudly
 * at the call site instead of at import time.
 */
export const env = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL!,
  supabasePublishableKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  // Explicit setting wins; on Render fall back to the service's public URL.
  siteUrl: (
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.RENDER_EXTERNAL_URL ||
    "http://localhost:3000"
  ).replace(/\/$/, ""),
};

type ServerSecret =
  | "SUPABASE_SECRET_KEY"
  | "SUPABASE_DB_URL"
  | "CRON_SECRET"
  | "RESEND_API_KEY"
  | "STRIPE_SECRET_KEY"
  | "STRIPE_WEBHOOK_SECRET";

export function requireServerEnv(name: ServerSecret): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required server environment variable: ${name}`);
  }
  return value;
}

export function optionalServerEnv(name: ServerSecret | "EMAIL_FROM"): string | undefined {
  return process.env[name] || undefined;
}

/** Dev-only demo sign-in: never enabled in production builds. */
export function isDevLoginEnabled(): boolean {
  return process.env.NODE_ENV === "development" && process.env.ENABLE_DEV_LOGIN === "true";
}
