import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { SubNav } from "@/components/sub-nav";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime, formatMoney } from "@/lib/format";
import { ORG_STATUS_LABELS, PAYMENT_STATUS_LABELS } from "@/lib/payments/labels";

export const metadata: Metadata = { title: "Organizations" };

export default async function OrganizationsPage({ searchParams }: PageProps<"/admin/organizations">) {
  const sp = await searchParams;
  const view = sp.view === "payments" ? "payments" : "all";
  const supabase = await createClient();
  let q = supabase
    .from("organizations")
    .select("id, name, created_at, enrollment_seq, amount_due_cents, currency, payment_status, status, associations(name), pricing_tiers(label)")
    .order("created_at", { ascending: false });
  if (view === "payments") q = q.in("payment_status", ["awaiting_approval", "invoice_sent"]);
  const { data, error } = await q;
  if (error) throw new Error(error.message);

  return (
    <>
      <PageHeader title="Organizations" description="Member organizations enrolled across all associations." />
      <SubNav
        items={[
          { href: "/admin/organizations", label: "All", exact: view === "all" },
          { href: "/admin/organizations?view=payments", label: "Payments pending", exact: view === "payments" },
        ]}
      />
      <Card className="p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Organization</TableHead>
              <TableHead>Association</TableHead>
              <TableHead className="text-right">#</TableHead>
              <TableHead>Tier</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead>Payment</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Enrolled</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.map((o) => (
              <TableRow key={o.id}>
                <TableCell className="font-medium">
                  <Link href={`/admin/organizations/${o.id}`} className="text-primary hover:underline">
                    {o.name}
                  </Link>
                </TableCell>
                <TableCell>{o.associations?.name}</TableCell>
                <TableCell className="text-right tabular-nums">{o.enrollment_seq}</TableCell>
                <TableCell>{o.pricing_tiers?.label ?? "—"}</TableCell>
                <TableCell className="text-right tabular-nums">{formatMoney(o.amount_due_cents, o.currency)}</TableCell>
                <TableCell>
                  <Badge variant={["awaiting_approval", "invoice_sent"].includes(o.payment_status) ? "default" : "secondary"}>
                    {PAYMENT_STATUS_LABELS[o.payment_status]}
                  </Badge>
                </TableCell>
                <TableCell>{ORG_STATUS_LABELS[o.status]}</TableCell>
                <TableCell className="whitespace-nowrap text-xs">{formatDateTime(o.created_at)}</TableCell>
              </TableRow>
            ))}
            {data.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="py-8 text-center text-muted-foreground">
                  Nothing here.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>
    </>
  );
}
