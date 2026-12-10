import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { createClient } from "@/lib/supabase/server";
import { ROLE_LABELS } from "@/lib/format";

export const metadata: Metadata = { title: "Users & roles" };

export default async function UsersPage() {
  const supabase = await createClient();
  const [{ data: memberships, error }, { data: profiles }] = await Promise.all([
    supabase
      .from("memberships")
      .select("id, user_id, role, associations(name), organizations(name)")
      .order("role"),
    supabase.from("profiles").select("id, email, full_name"),
  ]);
  if (error) throw new Error(error.message);
  const byId = new Map((profiles ?? []).map((p) => [p.id, p]));

  return (
    <>
      <PageHeader title="Users & roles" description="Every role assignment on the platform." />
      <Card className="p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Person</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Scope</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {memberships.map((m) => {
              const p = byId.get(m.user_id);
              return (
                <TableRow key={m.id}>
                  <TableCell className="font-medium">{p?.full_name ?? "—"}</TableCell>
                  <TableCell>{p?.email ?? m.user_id}</TableCell>
                  <TableCell>
                    <Badge variant="secondary">{ROLE_LABELS[m.role] ?? m.role}</Badge>
                  </TableCell>
                  <TableCell>
                    {m.organizations?.name ?? m.associations?.name ?? "Platform"}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Card>
    </>
  );
}
