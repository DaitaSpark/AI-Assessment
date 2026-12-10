import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { AggregateContent } from "@/lib/report/types";

export async function getAssociationStats(associationId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("association_stats", { p_association_id: associationId });
  if (error) throw new Error(error.message);
  return data?.[0] ?? null;
}

/** RLS returns the snapshot to association admins only when it covers enough organizations. */
export async function getAggregate(associationId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("association_aggregates")
    .select("org_count, min_org_group_size, content, computed_at")
    .eq("association_id", associationId)
    .maybeSingle();
  return data ? { ...data, content: data.content as unknown as AggregateContent } : null;
}
