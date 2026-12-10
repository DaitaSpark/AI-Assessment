import "server-only";
import { createClient } from "@/lib/supabase/server";

export async function getRoster(organizationId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("people")
    .select("id, full_name, title, email, role_level, location, is_field, can_view_report, is_participant, status, user_id, created_at")
    .eq("organization_id", organizationId)
    .order("full_name");
  if (error) throw new Error(`Could not load roster: ${error.message}`);
  return data ?? [];
}
export type RosterPerson = Awaited<ReturnType<typeof getRoster>>[number];

/** The organization's current (not closed/cancelled) assessment, if any. */
export async function getOpenAssessment(organizationId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("assessments")
    .select("*")
    .eq("organization_id", organizationId)
    .not("status", "in", "(closed,cancelled)")
    .maybeSingle();
  if (error) throw new Error(`Could not load assessment: ${error.message}`);
  return data;
}

export async function getLatestAssessment(organizationId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("assessments")
    .select("*")
    .eq("organization_id", organizationId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data;
}
