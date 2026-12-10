import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import { UploadMembersForm } from "./upload-form";

const PAGE_SIZE = 50;

const STATUS_VARIANT: Record<string, "secondary" | "outline" | "destructive"> = {
  completed: "secondary",
  pending_mapping: "outline",
  superseded: "outline",
  failed: "destructive",
};

export default async function MembersPage({ params, searchParams }: PageProps<"/admin/associations/[id]/members">) {
  const { id } = await params;
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const page = Math.max(1, Number(sp.page) || 1);
  const imported = typeof sp.imported === "string" ? sp.imported : null;

  const supabase = await createClient();
  const { data: imports, error } = await supabase
    .from("association_member_imports")
    .select("id, file_name, status, row_count, skipped_count, error, created_at, completed_at")
    .eq("association_id", id)
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) throw new Error(error.message);
  const current = imports.find((i) => i.status === "completed");

  let members: { id: string; org_name: string; member_id: string | null; email_domain: string | null; contact_name: string | null; contact_email: string | null }[] = [];
  let total = 0;
  if (current) {
    let query = supabase
      .from("association_members")
      .select("id, org_name, member_id, email_domain, contact_name, contact_email", { count: "exact" })
      .eq("import_id", current.id)
      .order("org_name")
      .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
    if (q) {
      const safe = q.replace(/[%,()]/g, " ");
      query = query.or(`org_name.ilike.%${safe}%,member_id.ilike.%${safe}%,email_domain.ilike.%${safe}%`);
    }
    const res = await query;
    if (res.error) throw new Error(res.error.message);
    members = res.data;
    total = res.count ?? 0;
  }
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const pageHref = (p: number) => `?${new URLSearchParams({ ...(q ? { q } : {}), page: String(p) })}`;

  return (
    <div className="grid gap-6">
      {imported && (
        <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          Imported {Number(imported).toLocaleString()} members. This list is now used to verify sign-ups.
        </p>
      )}
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <Card>
          <CardHeader>
            <CardTitle className="font-heading">Current member list</CardTitle>
            <CardDescription>
              {current
                ? `${current.row_count.toLocaleString()} members from ${current.file_name}, imported ${formatDateTime(current.completed_at)}.`
                : "No member list yet. Sign-ups can't be verified automatically until one is imported."}
            </CardDescription>
          </CardHeader>
          {current && (
            <CardContent className="grid gap-3">
              <form className="flex gap-2">
                <Input name="q" defaultValue={q} placeholder="Search name, member ID or domain" className="h-9" />
              </form>
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Organization</TableHead>
                      <TableHead>Member ID</TableHead>
                      <TableHead>Domain</TableHead>
                      <TableHead>Contact</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {members.map((m) => (
                      <TableRow key={m.id}>
                        <TableCell className="font-medium">{m.org_name}</TableCell>
                        <TableCell className="font-mono text-xs">{m.member_id ?? "—"}</TableCell>
                        <TableCell>{m.email_domain ?? "—"}</TableCell>
                        <TableCell className="text-xs">
                          {m.contact_name ?? ""}
                          {m.contact_email && <span className="block text-muted-foreground">{m.contact_email}</span>}
                        </TableCell>
                      </TableRow>
                    ))}
                    {members.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={4} className="py-6 text-center text-muted-foreground">
                          No matches.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
              {pages > 1 && (
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">
                    Page {page} of {pages} · {total.toLocaleString()} members
                  </span>
                  <div className="flex gap-3">
                    {page > 1 && <Link href={pageHref(page - 1)} className="font-semibold text-primary">← Previous</Link>}
                    {page < pages && <Link href={pageHref(page + 1)} className="font-semibold text-primary">Next →</Link>}
                  </div>
                </div>
              )}
            </CardContent>
          )}
        </Card>

        <div className="grid content-start gap-6">
          <Card>
            <CardHeader>
              <CardTitle className="font-heading">Upload a member list</CardTitle>
              <CardDescription>
                CSV or Excel (first sheet). You&apos;ll map columns next. Every column is stored, so
                person-level verification can be added later. A new upload replaces the current list.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <UploadMembersForm associationId={id} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="font-heading">Import history</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3">
              {imports.length === 0 && <p className="text-sm text-muted-foreground">No imports yet.</p>}
              {imports.map((i) => (
                <div key={i.id} className="grid gap-1 border-b pb-3 text-sm last:border-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium" title={i.file_name}>{i.file_name}</span>
                    <Badge variant={STATUS_VARIANT[i.status]}>{i.status.replace("_", " ")}</Badge>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {formatDateTime(i.created_at)} · {i.row_count.toLocaleString()} rows
                    {i.skipped_count ? ` · ${i.skipped_count} skipped` : ""}
                  </span>
                  {i.status === "pending_mapping" && (
                    <Link href={`/admin/associations/${id}/members/${i.id}`} className="text-xs font-semibold text-primary">
                      Finish mapping columns →
                    </Link>
                  )}
                  {i.error && <span className="text-xs text-destructive">{i.error}</span>}
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
