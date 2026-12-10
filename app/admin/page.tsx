import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { requireSuperAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export default async function AdminOverviewPage() {
  const { user } = await requireSuperAdmin();
  const supabase = await createClient();
  const count = (r: { count: number | null }) => r.count ?? 0;

  const [associations, organizations, reviewQueue, payments] = await Promise.all([
    supabase.from("associations").select("id", { count: "exact", head: true }),
    supabase.from("organizations").select("id", { count: "exact", head: true }),
    supabase.from("signups").select("id", { count: "exact", head: true }).in("review_status", ["pending_review", "enrollment_closed"]),
    supabase.from("organizations").select("id", { count: "exact", head: true }).in("payment_status", ["awaiting_approval", "invoice_sent"]),
  ]);

  return (
    <>
      <PageHeader
        eyebrow="Super Admin"
        title={`Welcome${user.fullName ? `, ${user.fullName.split(" ")[0]}` : ""}`}
        description="The system runs on its own; these queues are where it needs a human."
      />
      <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-muted-foreground">Needs attention</h2>
      <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Sign-ups to review" value={count(reviewQueue)} href="/admin/signups" />
        <StatCard label="Payments pending" value={count(payments)} href="/admin/organizations?view=payments" />
      </div>
      <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-muted-foreground">Platform</h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Associations" value={count(associations)} href="/admin/associations" />
        <StatCard label="Organizations" value={count(organizations)} href="/admin/organizations" />
      </div>
    </>
  );
}
