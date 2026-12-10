import { notFound } from "next/navigation";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime, formatMoney, ROLE_LABELS } from "@/lib/format";
import { ORG_STATUS_LABELS, PAYMENT_STATUS_LABELS } from "@/lib/payments/labels";
import { PaymentForm } from "./payment-form";
import { removeOrgMembership, resendPointPersonInvite } from "../actions";
import { AddAdminForm } from "./add-admin-form";
import { StripeControls } from "./stripe-controls";
import { stripeConfigured } from "@/lib/payments/stripe";
import { ApprovalBadge, AssessmentStatusBadge } from "@/components/org/assessment-status";
import { formatSurveyDate } from "@/lib/dates";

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

  const [{ data: memberships }, { data: audit }, { count: rosterCount }, { data: assessments }, { data: payments }] = await Promise.all([
    supabase.from("memberships").select("id, user_id, role").eq("organization_id", id),
    supabase
      .from("audit_log")
      .select("id, at, action, actor_user_id, before, after")
      .eq("entity", "organizations")
      .eq("entity_id", id)
      .order("at", { ascending: false })
      .limit(20),
    supabase.from("people").select("id", { count: "exact", head: true }).eq("organization_id", id),
    supabase.from("assessments").select("id, approval_status, status, proposed_start, proposed_end").eq("organization_id", id).order("created_at", { ascending: false }),
    supabase.from("payment_events").select("id, event_type, amount_cents, currency, result, received_at").eq("organization_id", id).order("received_at", { ascending: false }).limit(10),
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
                    <span className="flex items-center gap-2">
                      <Badge variant="outline">{ROLE_LABELS[m.role]}</Badge>
                      {(m.role !== "org_admin" || (memberships ?? []).filter((x) => x.role === "org_admin").length > 1) && (
                        <form action={removeOrgMembership}>
                          <input type="hidden" name="membershipId" value={m.id} />
                          <button type="submit" className="text-xs font-semibold text-destructive hover:underline" aria-label={`Remove ${who.get(m.user_id)?.email ?? "user"} access`}>
                            Remove
                          </button>
                        </form>
                      )}
                    </span>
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
          {o.status === "active" && (
            <Card>
              <CardHeader>
                <CardTitle className="font-heading">Add an organization admin</CardTitle>
                <CardDescription>Organizations can have more than one admin. Check the box to hand off the point-person role.</CardDescription>
              </CardHeader>
              <CardContent>
                <AddAdminForm orgId={o.id} />
              </CardContent>
            </Card>
          )}
          <Card>
            <CardHeader>
              <CardTitle className="font-heading">Roster & survey</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-2 text-sm">
              <p>
                {rosterCount ?? 0} people on the roster
              </p>
              {assessments?.map((a) => (
                <Link key={a.id} href={`/admin/launches/${a.id}`} className="flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 hover:bg-muted/40">
                  <ApprovalBadge value={a.approval_status} />
                  <AssessmentStatusBadge value={a.status} />
                  <span>
                    {formatSurveyDate(a.proposed_start)} – {formatSurveyDate(a.proposed_end)}
                  </span>
                </Link>
              ))}
              {!assessments?.length && <p className="text-muted-foreground">No survey dates proposed yet.</p>}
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
            <div className="mt-6 grid gap-3 border-t pt-4">
              <p className="text-sm font-semibold">Online payment (Stripe)</p>
              {!stripeConfigured() ? (
                <p className="text-sm text-muted-foreground">
                  Stripe isn&apos;t connected yet. Add <code>STRIPE_SECRET_KEY</code> and <code>STRIPE_WEBHOOK_SECRET</code> to enable invoices and card
                  links; payment status then updates automatically.
                </p>
              ) : ["paid", "waived", "not_required"].includes(o.payment_status) ? (
                <p className="text-sm text-muted-foreground">Nothing to collect.</p>
              ) : (
                <StripeControls orgId={o.id} />
              )}
              {(payments ?? []).length > 0 && (
                <ul className="grid gap-1 text-xs text-muted-foreground">
                  {(payments ?? []).map((p) => (
                    <li key={p.id}>
                      {formatDateTime(p.received_at)} · {p.event_type}
                      {p.amount_cents != null ? ` · ${formatMoney(p.amount_cents, (p.currency ?? "usd").toUpperCase())}` : ""} · {p.result}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
