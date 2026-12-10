import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { removeAssociationAdmin } from "../../actions";
import { InviteAdminForm } from "./invite-form";

export default async function AssociationAdminsPage({ params }: PageProps<"/admin/associations/[id]/admins">) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: memberships, error } = await supabase
    .from("memberships")
    .select("id, user_id, created_at")
    .eq("association_id", id)
    .eq("role", "association_admin");
  if (error) throw new Error(error.message);

  // Super admin already authorized by the layout; profiles are readable to super admins via RLS.
  const ids = memberships.map((m) => m.user_id);
  const { data: profiles } = ids.length
    ? await supabase.from("profiles").select("id, email, full_name").in("id", ids)
    : { data: [] };
  const byId = new Map((profiles ?? []).map((p) => [p.id, p]));

  // Last sign-in helps spot admins who never accepted their invite.
  const admin = createAdminClient();
  const lastSignIn = new Map<string, string | undefined>();
  await Promise.all(
    ids.map(async (uid) => {
      const { data } = await admin.auth.admin.getUserById(uid);
      lastSignIn.set(uid, data.user?.last_sign_in_at);
    }),
  );

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
      <Card>
        <CardHeader>
          <CardTitle className="font-heading">Association admins</CardTitle>
          <CardDescription>
            Association staff can follow enrollment, help verify sign-ups and see anonymized aggregates.
            They never see an individual organization&apos;s report.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-2">
          {memberships.length === 0 && <p className="text-sm text-muted-foreground">No association admins yet.</p>}
          {memberships.map((m) => {
            const p = byId.get(m.user_id);
            const seen = lastSignIn.get(m.user_id);
            return (
              <div key={m.id} className="flex items-center justify-between gap-4 rounded-lg border p-3">
                <div className="min-w-0">
                  <p className="font-medium">{p?.full_name ?? "—"}</p>
                  <p className="truncate text-sm text-muted-foreground">{p?.email}</p>
                  <p className="text-xs text-muted-foreground">
                    {seen ? `Last signed in ${new Date(seen).toLocaleDateString()}` : "Has not signed in yet"}
                  </p>
                </div>
                <form action={removeAssociationAdmin}>
                  <input type="hidden" name="membershipId" value={m.id} />
                  <input type="hidden" name="associationId" value={id} />
                  <button type="submit" className="text-sm font-semibold text-destructive hover:underline">
                    Remove
                  </button>
                </form>
              </div>
            );
          })}
        </CardContent>
      </Card>
      <Card className="content-start">
        <CardHeader>
          <CardTitle className="font-heading">Invite an admin</CardTitle>
          <CardDescription>Creates their account (if needed), grants access and sends a welcome email.</CardDescription>
        </CardHeader>
        <CardContent>
          <InviteAdminForm associationId={id} />
        </CardContent>
      </Card>
    </div>
  );
}
