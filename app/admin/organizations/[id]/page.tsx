import { notFound } from "next/navigation";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime, formatMoney, ROLE_LABELS } from "@/lib/format";
import { ORG_STATUS_LABELS, PAYMENT_STATUS_LABELS } from "@/lib/payments/labels";
import { PaymentForm } from "./payment-form";
import { resendPointPersonInvite } from "../actions";

export default async function AdminOrganizationPage({ params }: PageProps<"/admin/organizations/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data: o } = await supabase
    .from("organizations")
    .select("*, associations(id, name), pricing_tiers(label)")
    .eq("id", id)
    .maybeSingle();
  if (!o) notFound();

  const [{ data: memberships }, { data: audit }] = await Promise.all([
    supabase.from("memberships").select("id, user_id, role").eq("organization_id", id),
    supabase
      .from("audit_log")
      .select("id, at, action, actor_user_id, before, after")
      .eq("entity", "organizations")
      .eq("entity_id", id)
      .order("at", { ascending: false })
      .limit(20),
  ]);
  const userIds = [...new Set([...(memberships ?? []).map((m) => m.user_id), ...(audit ?? []).map((a) => a.actor_user_id).filter(Boolean) as string[]])];
  const { data: profiles } = userIds.length ? await supabase.from("profiles").select("id, email, full_name").in("id", userIds) : { data: [] };
  const who = new Map((profiles ?? []).map((p) => [p.id, p]));

  return (
    <>
      <Link href="/admin/organizations" className="mb-4 inline-block text-sm font-semibold text-muted-foreground hover:text-foreground">
        ← Organizations
      </Link>
      <PageHeader
        eyebrow={o.associations?.name}
        title={o.name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            Enrollment #{o.enrollment_seq} · {o.pricing_tiers?.label ?? "No tier"} · {formatMoney(o.amount_due_cents, o.currency)}
            <Badge variant="secondary">{ORG_STATUS_LABELS[o.status]}</Badge>
          </span>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_400px]">
        <div className="grid content-start gap-6">
          <Card>
            <CardHeader>
              <CardTitle className="font-heading">Point person & portal access</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 text-sm">
              <p>
                <span className="font-medium">{o.point_person_name ?? "—"}</span>
                {o.point_person_title ? `, ${o.point_person_title}` : ""}
                <span className="block text-muted-foreground">{o.point_person_email}</span>
              </p>
              <div className="grid gap-1">
                {(memberships ?? []).map((m) => (
                  <div key={m.id} className="flex items-center justify-between rounded-lg border px-3 py-2">
                    <span>{who.get(m.user_id)?.email ?? m.user_id}</span>
                    <Badge variant="outline">{ROLE_LABELS[m.role]}</Badge>
                  </div>
                ))}
                {(memberships ?? []).length === 0 && (
                  <p className="text-muted-foreground">
                    {o.status === "awaiting_payment"
                      ? "No portal access yet — the point person is invited when the payment hold is released."
                      : "No portal users yet."}
                  </p>
                )}
              </div>
              {o.status === "active" && o.point_person_email && (
                <form action={resendPointPersonInvite}>
                  <input type="hidden" name="orgId" value={o.id} />
                  <button className="text-xs font-semibold text-primary hover:underline" type="submit">
                    Ensure point person access & send invite
                  </button>
                </form>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="font-heading">History</CardTitle>
              <CardDescription>Changes to this organization (from the audit log).</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-2 text-sm">
              {(audit ?? []).map((a) => {
                const before = (a.before ?? {}) as Record<string, unknown>;
                const after = (a.after ?? {}) as Record<string, unknown>;
                const changed = Object.keys(after).filter((k) => k !== "updated_at" && JSON.stringify(after[k]) !== JSON.stringify(before[k]));
                return (
                  <div key={a.id} className="border-b pb-2 last:border-0">
                    <span className="text-xs text-muted-foreground">{formatDateTime(a.at)} · {a.actor_user_id ? (who.get(a.actor_user_id)?.email ?? "user") : "system"}</span>
                    <p>
                      {a.action}
                      {a.action === "update" && changed.length > 0 && (
                        <span className="text-muted-foreground">
                          {" "}— {changed.map((k) => `${k}: ${String(before[k] ?? "—")} → ${String(after[k] ?? "—")}`).join("; ")}
                        </span>
                      )}
                    </p>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </div>
        <Card className="content-start">
          <CardHeader>
            <CardTitle className="font-heading">Payment</CardTitle>
            <CardDescription>
              Current: {PAYMENT_STATUS_LABELS[o.payment_status]}. Setting it to Paid, Waived or Not required releases the
              hold and invites the point person.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <PaymentForm
              org={{
                id: o.id,
                paymentStatus: o.payment_status,
                paymentMethod: o.payment_method ?? "",
                invoiceNumber: o.invoice_number ?? "",
                notes: o.payment_notes ?? "",
                amountDue: (o.amount_due_cents / 100).toFixed(2),
              }}
            />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
