import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { QueueRow } from "@/components/signups/signup-queue";
import type { SignupDetailData } from "@/components/signups/signup-detail";

export const QUEUE_STATUSES = ["pending_review", "enrollment_closed"] as const;

/** Sign-ups visible to the current user (RLS: super admin all, association admin own). */
export async function listSignups(opts: { view: "queue" | "all"; associationId?: string }): Promise<QueueRow[]> {
  const supabase = await createClient();
  let q = supabase
    .from("signups")
    .select("id, created_at, org_name, submitter_name, submitter_email, match_status, match_score, review_status, associations(name)")
    .order("created_at", { ascending: false })
    .limit(300);
  if (opts.view === "queue") q = q.in("review_status", [...QUEUE_STATUSES]);
  if (opts.associationId) q = q.eq("association_id", opts.associationId);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data;
}

export async function getSignup(id: string): Promise<SignupDetailData | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("signups")
    .select(
      "id, created_at, source, org_name, normalized_name, member_id_input, email_domain, submitter_name, submitter_email, submitter_title, point_person_name, point_person_email, point_person_title, match_status, match_score, match_reason, match_candidates, review_status, reviewed_at, rejection_reason, review_notes, organization_id, duplicate_of_org_id, association_id, associations(name)",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}
