import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";

export const metadata: Metadata = { title: "Associations" };

export default async function AssociationsPage() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("associations")
    .select("id, name, slug, is_active, created_at, organizations(count)")
    .order("name");
  if (error) throw new Error(error.message);

  return (
    <>
      <PageHeader
        title="Associations"
        description="Membership associations that distribute the assessment to their members."
        actions={
          <Link href="/admin/associations/new" className={buttonVariants({ className: "h-9 font-semibold" })}>
            New association
          </Link>
        }
      />
      <Card className="p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Sign-up link</TableHead>
              <TableHead className="text-right">Organizations</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Created</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.map((a) => (
              <TableRow key={a.id}>
                <TableCell className="font-medium">
                  <Link href={`/admin/associations/${a.id}`} className="text-primary hover:underline">
                    {a.name}
                  </Link>
                </TableCell>
                <TableCell className="font-mono text-xs">/join/{a.slug}</TableCell>
                <TableCell className="text-right tabular-nums">{a.organizations[0]?.count ?? 0}</TableCell>
                <TableCell>
                  <Badge variant={a.is_active ? "secondary" : "outline"}>
                    {a.is_active ? "Active" : "Inactive"}
                  </Badge>
                </TableCell>
                <TableCell>{formatDateTime(a.created_at)}</TableCell>
              </TableRow>
            ))}
            {data.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                  No associations yet.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>
    </>
  );
}
