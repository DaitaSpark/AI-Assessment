import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDateTime } from "@/lib/format";
import { ReviewBadge, matchLabel } from "./signup-status";
import { ReviewActions } from "./review-actions";

export type SignupDetailData = {
  id: string;
  created_at: string;
  source: string;
  org_name: string;
  normalized_name: string;
  member_id_input: string | null;
  email_domain: string | null;
  submitter_name: string;
  submitter_email: string;
  submitter_title: string | null;
  point_person_name: string;
  point_person_email: string;
  point_person_title: string | null;
  match_status: string;
  match_score: number | null;
  match_reason: string | null;
  match_candidates: unknown;
  review_status: string;
  reviewed_at: string | null;
  rejection_reason: string | null;
  review_notes: string | null;
  organization_id: string | null;
  duplicate_of_org_id: string | null;
  associations: { name: string } | null;
};

const REASON_LABEL: Record<string, string> = {
  member_id: "member ID (name agrees)",
  member_id_name_mismatch: "member ID, but the organization name differs",
  exact_name: "organization name",
  similar_name: "similar organization name",
  same_domain: "same email domain",
};

const DECISION_TEXT: Record<string, string> = {
  approved: "Approved — the organization is enrolled",
  auto_approved: "Approved automatically (matched the member list)",
  rejected: "Rejected — the applicant was emailed",
  duplicate: "Duplicate — the organization was already enrolled",
};

type Candidate ={ org_name: string; member_id: string | null; score: number; reason: string };

export function SignupDetail({ s, orgHref }: { s: SignupDetailData; orgHref?: (id: string) => string }) {
  const candidates = (Array.isArray(s.match_candidates) ? s.match_candidates : []) as Candidate[];
  const reviewable = s.review_status === "pending_review" || s.review_status === "enrollment_closed";

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
      <div className="grid content-start gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-3 font-heading text-xl">
              {s.org_name} <ReviewBadge status={s.review_status} />
            </CardTitle>
            <CardDescription>
              {s.associations?.name} · submitted {formatDateTime(s.created_at)}
              {s.source === "admin" ? " · entered by our team" : ""}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 text-sm sm:grid-cols-2">
            <Info label="Organization" value={s.org_name} sub={`normalized: ${s.normalized_name}`} />
            <Info label="Member ID given" value={s.member_id_input ?? "—"} />
            <Info label="Submitted by" value={s.submitter_name} sub={[s.submitter_title, s.submitter_email].filter(Boolean).join(" · ")} />
            <Info label="Point person" value={s.point_person_name} sub={[s.point_person_title, s.point_person_email].filter(Boolean).join(" · ")} />
            <Info label="Email domain" value={s.email_domain ?? "— (personal email or none)"} />
            {s.reviewed_at && <Info label="Reviewed" value={formatDateTime(s.reviewed_at)} sub={s.rejection_reason ? `Reason: ${s.rejection_reason}${s.review_notes ? ` — ${s.review_notes}` : ""}` : undefined} />}
            {s.organization_id && orgHref && (
              <div className="sm:col-span-2">
                <Link href={orgHref(s.organization_id)} className="font-semibold text-primary hover:underline">
                  View enrolled organization →
                </Link>
              </div>
            )}
            {s.duplicate_of_org_id && orgHref && (
              <div className="sm:col-span-2">
                <Link href={orgHref(s.duplicate_of_org_id)} className="font-semibold text-primary hover:underline">
                  View the existing enrolled organization →
                </Link>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="font-heading">Membership verification: {matchLabel(s.match_status)}</CardTitle>
            <CardDescription>
              {s.match_status === "matched" && `Matched on ${REASON_LABEL[s.match_reason ?? ""] ?? s.match_reason}.`}
              {s.match_status === "fuzzy" && "Possible matches in the member list. Similar names are never approved automatically — please confirm."}
              {s.match_status === "no_match" && "Nothing similar was found in the association's current member list."}
            </CardDescription>
          </CardHeader>
          {candidates.length > 0 && (
            <CardContent className="grid gap-2">
              {candidates.map((c, i) => (
                <div key={i} className="flex items-center justify-between rounded-lg border p-3 text-sm">
                  <div>
                    <p className="font-medium">{c.org_name}</p>
                    <p className="text-xs text-muted-foreground">
                      {c.member_id ? `Member ${c.member_id} · ` : ""}
                      {REASON_LABEL[c.reason] ?? c.reason}
                    </p>
                  </div>
                  <span className="font-heading text-lg font-bold tabular-nums">{Math.round(c.score * 100)}%</span>
                </div>
              ))}
            </CardContent>
          )}
        </Card>
      </div>

      <Card className="content-start">
        <CardHeader>
          <CardTitle className="font-heading">Decision</CardTitle>
          <CardDescription>
            {reviewable
              ? "Approving enrolls the organization, assigns its pricing tier and invites the point person (or holds it for payment)."
              : `Decided: ${DECISION_TEXT[s.review_status] ?? s.review_status}${s.reviewed_at ? ` on ${formatDateTime(s.reviewed_at)}` : ""}.`}
          </CardDescription>
        </CardHeader>
        {reviewable && (
          <CardContent>
            <ReviewActions signupId={s.id} />
          </CardContent>
        )}
      </Card>
    </div>
  );
}

function Info({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="grid gap-0.5">
      <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{label}</span>
      <span className="font-medium">{value}</span>
      {sub && <span className="text-xs text-muted-foreground">{sub}</span>}
    </div>
  );
}
