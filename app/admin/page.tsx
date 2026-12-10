import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { requireSuperAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export default async function AdminOverviewPage() {
  const { user } = await requireSuperAdmin();
  const supabase = await createClient();

  const [associations, organizations, memberships] = await Promise.all([
    supabase.from("associations").select("id", { count: "exact", head: true }),
    supabase.from("organizations").select("id", { count: "exact", head: true }),
    supabase.from("memberships").select("id", { count: "exact", head: true }),
  ]);

  return (
    <>
      <PageHeader
        eyebrow="Super Admin"
        title={`Welcome${user.fullName ? `, ${user.fullName.split(" ")[0]}` : ""}`}
        description="Run associations, enrollments and assessments. Exception queues appear here as they need attention."
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Associations" value={associations.count ?? 0} href="/admin/associations" />
        <StatCard label="Organizations" value={organizations.count ?? 0} href="/admin/organizations" />
        <StatCard label="Role assignments" value={memberships.count ?? 0} href="/admin/users" />
      </div>
    </>
  );
}
