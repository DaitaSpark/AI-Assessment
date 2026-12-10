import { config } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../../lib/supabase/database.types";

config({ path: ".env.local", quiet: true });

export function need(name: string): string {
  const v = process.env[name];
  if (!v) {
    console.error(`Missing ${name} in .env.local`);
    process.exit(1);
  }
  return v;
}

/** Service-role client for scripts (bypasses RLS). */
export function adminClient() {
  return createClient<Database>(need("NEXT_PUBLIC_SUPABASE_URL"), need("SUPABASE_SECRET_KEY"), {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
