import { Badge } from "@/components/ui/badge";

const REVIEW: Record<string, { label: string; variant: "secondary" | "outline" | "destructive" | "default" }> = {
  pending_review: { label: "Needs review", variant: "default" },
  auto_approved: { label: "Auto-approved", variant: "secondary" },
  approved: { label: "Approved", variant: "secondary" },
  rejected: { label: "Rejected", variant: "destructive" },
  duplicate: { label: "Duplicate", variant: "outline" },
  enrollment_closed: { label: "Enrollment full", variant: "default" },
};

const MATCH: Record<string, string> = {
  matched: "Matched",
  fuzzy: "Possible match",
  no_match: "Not found",
};

export function ReviewBadge({ status }: { status: string }) {
  const s = REVIEW[status] ?? { label: status, variant: "outline" as const };
  return <Badge variant={s.variant}>{s.label}</Badge>;
}

export function matchLabel(status: string) {
  return MATCH[status] ?? status;
}
