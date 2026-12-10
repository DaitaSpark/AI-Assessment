import "server-only";
import { createClient } from "@/lib/supabase/server";

export type ProgressRow = {
  dimension: "overall" | "location" | "role_level" | "workplace";
  group_key: string;
  invited: number | null;
  started: number | null;
  completed: number | null;
  suppressed: boolean;
};

/** Response progress via the DB function (authorizes the caller and suppresses small groups). */
export async function getProgress(assessmentId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("assessment_progress", { p_assessment_id: assessmentId });
  if (error) throw new Error(`Could not load progress: ${error.message}`);
  const rows = (data ?? []) as ProgressRow[];
  const overall = rows.find((r) => r.dimension === "overall");
  return {
    overall: overall ?? null,
    byLocation: rows.filter((r) => r.dimension === "location"),
    byRoleLevel: rows.filter((r) => r.dimension === "role_level"),
    byWorkplace: rows.filter((r) => r.dimension === "workplace"),
  };
}
export type Progress = Awaited<ReturnType<typeof getProgress>>;
