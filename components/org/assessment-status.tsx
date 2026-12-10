import { Badge } from "@/components/ui/badge";

const APPROVAL: Record<string, { label: string; className: string }> = {
  draft: { label: "Not proposed", className: "bg-muted text-muted-foreground" },
  pending_review: { label: "Awaiting approval", className: "bg-amber-100 text-amber-900" },
  approved: { label: "Approved", className: "bg-emerald-100 text-emerald-900" },
  changes_requested: { label: "Changes requested", className: "bg-red-100 text-red-900" },
};

const STATUS: Record<string, { label: string; className: string }> = {
  planning: { label: "Planning", className: "bg-muted text-muted-foreground" },
  scheduled: { label: "Scheduled", className: "bg-blue-100 text-blue-900" },
  live: { label: "Survey open", className: "bg-emerald-100 text-emerald-900" },
  closed: { label: "Closed", className: "bg-slate-200 text-slate-900" },
  cancelled: { label: "Cancelled", className: "bg-slate-200 text-slate-900" },
};

export function ApprovalBadge({ value }: { value: string }) {
  const v = APPROVAL[value] ?? { label: value, className: "" };
  return <Badge className={`rounded-full font-semibold ${v.className}`}>{v.label}</Badge>;
}

export function AssessmentStatusBadge({ value }: { value: string }) {
  const v = STATUS[value] ?? { label: value, className: "" };
  return <Badge className={`rounded-full font-semibold ${v.className}`}>{v.label}</Badge>;
}
