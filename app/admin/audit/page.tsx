import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";

export const metadata: Metadata = { title: "Audit log" };

/** Summarize which fields changed between before/after snapshots. */
function changedFields(before: unknown, after: unknown): string {
  if (!before || !after || typeof before !== "object" || typeof after !== "object") return "";
  const b = before as Record<string, unknown>;
  const a = after as Record<string, unknown>;
  return Object.keys(a)
    .filter((k) => k !== "updated_at" && JSON.stringify(a[k]) !== JSON.stringify(b[k]))
    .join(", ");
}

export default async function AuditPage({ searchParams }: PageProps<"/admin/audit">) {
  const params = await searchParams;
  const entity = typeof params.entity === "string" ? params.entity : undefined;

  const supabase = await createClient();
  let query = supabase
    .from("audit_log")
    .select("id, at, actor_user_id, actor_role, action, entity, entity_id, before, after")
    .order("at", { ascending: false })
    .limit(200);
  if (entity) query = query.eq("entity", entity);
  const [{ data, error }, { data: profiles }] = await Promise.all([
    query,
    supabase.from("profiles").select("id, email"),
  ]);
  if (error) throw new Error(error.message);
  const emailById = new Map((profiles ?? []).map((p) => [p.id, p.email]));

  return (
    <>
      <PageHeader
        title="Audit log"
        description="Append-only record of admin actions (latest 200). Who, what, when, before and after."
      />
      <Card className="p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>When</TableHead>
              <TableHead>Actor</TableHead>
              <TableHead>Action</TableHead>
              <TableHead>Entity</TableHead>
              <TableHead>Changed</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.map((e) => (
              <TableRow key={e.id}>
                <TableCell className="whitespace-nowrap">{formatDateTime(e.at)}</TableCell>
                <TableCell>
                  {e.actor_user_id
                    ? (emailById.get(e.actor_user_id) ?? e.actor_user_id)
                    : <span className="text-muted-foreground">system{e.actor_role ? ` (${e.actor_role})` : ""}</span>}
                </TableCell>
                <TableCell>
                  <Badge variant="outline">{e.action}</Badge>
                </TableCell>
                <TableCell>
                  <Link href={`/admin/audit?entity=${e.entity}`} className="hover:underline">
                    {e.entity}
                  </Link>
                  <span className="block font-mono text-[11px] text-muted-foreground">{e.entity_id}</span>
                </TableCell>
                <TableCell className="max-w-xs truncate text-xs text-muted-foreground">
                  {e.action === "update" ? changedFields(e.before, e.after) : ""}
                </TableCell>
              </TableRow>
            ))}
            {data.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                  No audit entries.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>
    </>
  );
}
