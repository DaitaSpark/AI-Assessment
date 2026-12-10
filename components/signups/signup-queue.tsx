import Link from "next/link";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTime } from "@/lib/format";
import { ReviewBadge, matchLabel } from "./signup-status";

export type QueueRow = {
  id: string;
  created_at: string;
  org_name: string;
  submitter_name: string;
  submitter_email: string;
  match_status: string;
  match_score: number | null;
  review_status: string;
  associations?: { name: string } | null;
};

export function SignupQueue({ rows, hrefBase, showAssociation }: { rows: QueueRow[]; hrefBase: string; showAssociation?: boolean }) {
  return (
    <Card className="p-0">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Submitted</TableHead>
            <TableHead>Organization</TableHead>
            {showAssociation && <TableHead>Association</TableHead>}
            <TableHead>Submitted by</TableHead>
            <TableHead>Verification</TableHead>
            <TableHead>Status</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((s) => (
            <TableRow key={s.id}>
              <TableCell className="whitespace-nowrap text-xs">{formatDateTime(s.created_at)}</TableCell>
              <TableCell className="font-medium">
                <Link href={`${hrefBase}/${s.id}`} className="text-primary hover:underline">
                  {s.org_name}
                </Link>
              </TableCell>
              {showAssociation && <TableCell>{s.associations?.name}</TableCell>}
              <TableCell className="text-sm">
                {s.submitter_name}
                <span className="block text-xs text-muted-foreground">{s.submitter_email}</span>
              </TableCell>
              <TableCell className="text-sm">
                {matchLabel(s.match_status)}
                {s.match_score != null && s.match_status !== "matched" && (
                  <span className="text-xs text-muted-foreground"> ({Math.round(s.match_score * 100)}%)</span>
                )}
              </TableCell>
              <TableCell>
                <ReviewBadge status={s.review_status} />
              </TableCell>
            </TableRow>
          ))}
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={showAssociation ? 6 : 5} className="py-8 text-center text-muted-foreground">
                Nothing here.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </Card>
  );
}
