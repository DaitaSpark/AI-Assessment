import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { env, requireServerEnv } from "@/lib/env";

/**
 * Service-role Supabase client. BYPASSES RLS.
 *
 * Use only in server code for operations that must not be trusted to the
 * client (AGENTS.md §10): sign-up verification, tier assignment, survey token
 * handling, scheduled jobs, auth admin calls. Always authorize the caller
 * BEFORE using this client, and prefer the user-scoped client otherwise so the
 * audit log records the actor.
 */
export function createAdminClient() {
  return createClient<Database>(env.supabaseUrl, requireServerEnv("SUPABASE_SECRET_KEY"), {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
