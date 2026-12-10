import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";

export const metadata: Metadata = { title: "Email outbox" };

const VARIANT: Record<string, "secondary" | "outline" | "destructive"> = {
  sent: "secondary",
  queued: "outline",
  suppressed: "outline",
  failed: "destructive",
};

export default async function EmailOutboxPage({ searchParams }: PageProps<"/admin/emails">) {
  const sp = await searchParams;
  const selected = typeof sp.id === "string" ? sp.id : null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("email_outbox")
    .select("id, created_at, template, to_email, subject, status, status_reason")
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw new Error(error.message);

  const detail = selected
    ? (await supabase.from("email_outbox").select("id, subject, to_email, html, status, status_reason").eq("id", selected).maybeSingle()).data
    : null;

  return (
    <>
      <PageHeader
        title="Email outbox"
        description="Every email the platform generates. 'Suppressed' emails were recorded but not delivered (no email provider configured yet, or safe mode)."
      />
      <div className="grid gap-6 xl:grid-cols-[1fr_520px]">
        <Card className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>To</TableHead>
                <TableHead>Subject</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.map((e) => (
                <TableRow key={e.id} data-state={e.id === selected ? "selected" : undefined}>
                  <TableCell className="whitespace-nowrap text-xs">{formatDateTime(e.created_at)}</TableCell>
                  <TableCell className="text-sm">{e.to_email}</TableCell>
                  <TableCell>
                    <Link href={`/admin/emails?id=${e.id}`} className="text-primary hover:underline">
                      {e.subject}
                    </Link>
                    <span className="block text-xs text-muted-foreground">{e.template}</span>
                  </TableCell>
                  <TableCell>
                    <Badge variant={VARIANT[e.status]} title={e.status_reason ?? undefined}>
                      {e.status}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
              {data.length === 0 && (
                <TableRow>
                  <TableCell colSpan={4} className="py-8 text-center text-muted-foreground">
                    No emails yet.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </Card>
        {detail && (
          <Card className="content-start">
            <CardHeader>
              <CardTitle className="text-base">{detail.subject}</CardTitle>
              <p className="text-xs text-muted-foreground">
                To {detail.to_email} · {detail.status}
                {detail.status_reason ? ` — ${detail.status_reason}` : ""}
              </p>
            </CardHeader>
            <CardContent>
              <iframe
                title="Email preview"
                sandbox=""
                srcDoc={detail.html}
                className="h-[640px] w-full rounded-lg border bg-white"
              />
            </CardContent>
          </Card>
        )}
      </div>
    </>
  );
}
