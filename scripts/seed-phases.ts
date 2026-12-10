import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../lib/supabase/database.types";

export type SeedContext = {
  associationId: string;
  organizationId: string;
  userIds: Record<string, string>;
};

/** Seed steps added by later phases (pricing tiers, member DB, roster, …). */
export async function seedLaterPhases(db: SupabaseClient<Database>, ctx: SeedContext): Promise<void> {
  void db;
  void ctx;
}
