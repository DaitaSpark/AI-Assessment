import "server-only";
import { createHash } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/database.types";
import { normalizeMemberId, normalizeOrgName, orgDomain } from "@/lib/matching/normalize";
import { parseBranding } from "@/lib/associations/branding";
import { sendEmail } from "@/lib/email/send";
import type { EmailBranding } from "@/lib/email/render";
import { ensureAuthUser } from "@/lib/users";
import { logAudit } from "@/lib/audit";
import { env, optionalServerEnv } from "@/lib/env";
import { formatMoney } from "@/lib/format";
import { REJECTION_REASONS, type RejectionReason, type SignupInput } from "./schema";

export type SignupOutcome =
  | { kind: "enrolled_free"; orgName: string }
  | { kind: "enrolled_payment"; orgName: string; amount: string }
  | { kind: "pending_review" }
  | { kind: "duplicate"; contactName: string | null }
  | { kind: "enrollment_closed" }
  | { kind: "rate_limited" };

type EnrollResult = {
  result: "enrolled" | "duplicate" | "enrollment_closed" | "already_enrolled";
  organization_id?: string;
  enrollment_seq?: number;
  tier_label?: string;
  price_cents?: number;
  currency?: string;
  payment_status?: string;
  status?: string;
  point_person_name?: string | null;
  point_person_email?: string | null;
};

export type Association = { id: string; name: string; slug: string; branding: EmailBranding & { shortName: string } };

const MAX_SIGNUPS_PER_IP_PER_HOUR = 10;

export function hashIp(ip: string | null): string | null {
  if (!ip) return null;
  const salt = optionalServerEnv("CRON_SECRET") ?? "ip-salt";
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 32);
}

export async function loadAssociation(id: string): Promise<Association> {
  const db = createAdminClient();
  const { data, error } = await db.from("associations").select("id, name, slug, branding").eq("id", id).single();
  if (error) throw new Error(error.message);
  const b = parseBranding(data.branding);
  return {
    id: data.id,
    name: data.name,
    slug: data.slug,
    branding: { brandName: b.shortName || data.name, shortName: b.shortName || data.name, primaryColor: b.primaryColor, logoUrl: b.logoUrl },
  };
}

export async function platformAdminEmails(): Promise<string[]> {
  const db = createAdminClient();
  const { data } = await db.from("memberships").select("user_id").eq("role", "super_admin");
  const ids = (data ?? []).map((m) => m.user_id);
  if (!ids.length) return [];
  const { data: profiles } = await db.from("profiles").select("email").in("id", ids);
  return (profiles ?? []).map((p) => p.email);
}

async function associationAdminEmails(associationId: string): Promise<string[]> {
  const db = createAdminClient();
  const { data } = await db
    .from("memberships")
    .select("user_id")
    .eq("role", "association_admin")
    .eq("association_id", associationId);
  const ids = (data ?? []).map((m) => m.user_id);
  if (!ids.length) return [];
  const { data: profiles } = await db.from("profiles").select("email").in("id", ids);
  return (profiles ?? []).map((p) => p.email);
}

// ---------------------------------------------------------------------------
// Submission
// ---------------------------------------------------------------------------
export async function submitSignup(
  associationId: string,
  input: SignupInput,
  meta: { source: "self" | "admin"; actorId?: string | null; ip?: string | null; userAgent?: string | null; skipVerification?: boolean },
): Promise<SignupOutcome> {
  const db = createAdminClient();
  const ipHash = hashIp(meta.ip ?? null);

  if (meta.source === "self" && ipHash) {
    const since = new Date(Date.now() - 3600_000).toISOString();
    const { count } = await db
      .from("signups")
      .select("id", { count: "exact", head: true })
      .eq("ip_hash", ipHash)
      .gte("created_at", since);
    if ((count ?? 0) >= MAX_SIGNUPS_PER_IP_PER_HOUR) return { kind: "rate_limited" };
  }

  const normalized = normalizeOrgName(input.orgName);
  const memberRef = normalizeMemberId(input.memberId);
  const domain = orgDomain(input.pointPersonEmail) ?? orgDomain(input.submitterEmail);

  const { data: candidates, error: matchErr } = await db.rpc("match_signup_member", {
    p_association_id: associationId,
    p_normalized: normalized,
    p_member_ref: memberRef ?? "",
    p_domain: domain ?? "",
  });
  if (matchErr) throw new Error(`Verification failed: ${matchErr.message}`);
  const best = candidates?.[0];
  const matchStatus = best ? (best.match_status as "matched" | "fuzzy") : "no_match";

  const { data: signup, error } = await db
    .from("signups")
    .insert({
      association_id: associationId,
      source: meta.source,
      org_name: input.orgName,
      normalized_name: normalized,
      member_id_input: input.memberId || null,
      member_ref: memberRef,
      email_domain: domain,
      submitter_name: input.submitterName,
      submitter_email: input.submitterEmail,
      submitter_title: input.submitterTitle || null,
      point_person_name: input.pointPersonName,
      point_person_title: input.pointPersonTitle || null,
      point_person_email: input.pointPersonEmail,
      point_person_is_submitter: input.pointPersonIsSubmitter,
      match_status: matchStatus,
      matched_member_id: matchStatus === "matched" ? best!.member_row_id : null,
      match_score: best?.score ?? null,
      match_reason: best?.reason ?? null,
      match_candidates: (candidates ?? []) as unknown as Json[],
      ip_hash: ipHash,
      user_agent: meta.userAgent?.slice(0, 300) ?? null,
    })
    .select("id")
    .single();
  if (error) throw new Error(`Could not save sign-up: ${error.message}`);

  const association = await loadAssociation(associationId);

  // Matched (or admin entering on an org's behalf and vouching) -> enroll now.
  if (matchStatus === "matched" || meta.skipVerification) {
    return enrollAndNotify(signup.id, association, meta.skipVerification ? (meta.actorId ?? null) : null);
  }

  // Fuzzy / no match -> exception queue.
  await notifySubmitterPending(signup.id, association);
  await notifyReviewers(signup.id, association, matchStatus);
  return { kind: "pending_review" };
}

// ---------------------------------------------------------------------------
// Review actions
// ---------------------------------------------------------------------------
export async function approveSignup(signupId: string, actorId: string): Promise<SignupOutcome> {
  const db = createAdminClient();
  const { data: s, error } = await db.from("signups").select("association_id, review_status").eq("id", signupId).single();
  if (error) throw new Error(error.message);
  if (!["pending_review", "enrollment_closed"].includes(s.review_status)) {
    throw new Error(`This sign-up is already ${s.review_status.replace("_", " ")}.`);
  }
  const association = await loadAssociation(s.association_id);
  return enrollAndNotify(signupId, association, actorId);
}

export async function rejectSignup(signupId: string, actorId: string, reason: RejectionReason, note: string) {
  const db = createAdminClient();
  const { data: s, error } = await db
    .from("signups")
    .select("association_id, review_status, submitter_email, submitter_name, org_name")
    .eq("id", signupId)
    .single();
  if (error) throw new Error(error.message);
  if (!["pending_review", "enrollment_closed"].includes(s.review_status)) {
    throw new Error(`This sign-up is already ${s.review_status.replace("_", " ")}.`);
  }
  const association = await loadAssociation(s.association_id);
  const reasonText = REJECTION_REASONS[reason].text.replaceAll("{association}", association.name);
  const message = [reasonText, note.trim()].filter(Boolean).join(" ");

  const { error: upErr } = await db
    .from("signups")
    .update({
      review_status: "rejected",
      rejection_reason: reason,
      review_notes: note.trim() || null,
      reviewed_by: actorId,
      reviewed_at: new Date().toISOString(),
    })
    .eq("id", signupId);
  if (upErr) throw new Error(upErr.message);

  await logAudit({ actorUserId: actorId, action: "signup.reject", entity: "signups", entityId: signupId, associationId: association.id, after: { reason, note } });

  await sendEmail({
    template: "signup_rejected",
    to: s.submitter_email,
    subject: `Your ${association.branding.shortName} AI Leadership Assessment sign-up`,
    associationId: association.id,
    createdBy: actorId,
    content: {
      heading: `Thank you for your interest, ${s.submitter_name.split(" ")[0]}`,
      paragraphs: [
        `Thank you for signing up ${s.org_name} for the ${association.name} AI Leadership Assessment.`,
        message || "Unfortunately we weren't able to approve this sign-up.",
        `If you believe this is a mistake, please reply to this email or contact ${association.name} and we'll take another look.`,
      ],
      branding: association.branding,
    },
  });
}

// ---------------------------------------------------------------------------
// Enrollment + onboarding
// ---------------------------------------------------------------------------
async function enrollAndNotify(signupId: string, association: Association, actorId: string | null): Promise<SignupOutcome> {
  const db = createAdminClient();
  const { data, error } = await db.rpc("enroll_signup", { p_signup_id: signupId, p_actor_id: actorId ?? undefined });
  if (error) throw new Error(`Enrollment failed: ${error.message}`);
  const r = data as unknown as EnrollResult;

  const { data: s } = await db
    .from("signups")
    .select("org_name, submitter_name, submitter_email, point_person_name, point_person_email, point_person_is_submitter")
    .eq("id", signupId)
    .single();
  if (!s) throw new Error("Sign-up vanished during enrollment.");

  if (r.result === "duplicate") {
    await notifyDuplicate(association, s, r);
    return { kind: "duplicate", contactName: r.point_person_name ?? null };
  }
  if (r.result === "enrollment_closed") {
    await notifyReviewers(signupId, association, "enrollment_closed");
    await sendEmail({
      template: "signup_enrollment_closed",
      to: s.submitter_email,
      subject: `Your ${association.branding.shortName} AI Leadership Assessment sign-up`,
      associationId: association.id,
      content: {
        heading: "We've received your sign-up",
        paragraphs: [
          `Thank you for signing up ${s.org_name}. Enrollment is currently full, so our team will review your request and follow up with you directly.`,
        ],
        branding: association.branding,
      },
    });
    return { kind: "enrollment_closed" };
  }

  const orgId = r.organization_id!;
  if (r.status === "active") {
    await onboardOrganization(orgId, actorId);
    if (!s.point_person_is_submitter) {
      await sendEmail({
        template: "signup_enrolled_submitter",
        to: s.submitter_email,
        subject: `${s.org_name} is enrolled in the AI Leadership Assessment`,
        associationId: association.id,
        organizationId: orgId,
        content: {
          heading: "You're enrolled",
          paragraphs: [
            `${s.org_name} is enrolled in the ${association.name} AI Leadership Assessment.`,
            `We've invited ${s.point_person_name} (${s.point_person_email}) to set up your assessment.`,
          ],
          branding: association.branding,
        },
      });
    }
    return { kind: "enrolled_free", orgName: s.org_name };
  }

  // Paid tier: hold for payment approval.
  const amount = formatMoney(r.price_cents ?? 0, r.currency ?? "USD");
  const recipients = new Set([s.submitter_email, s.point_person_email]);
  for (const to of recipients) {
    await sendEmail({
      template: "signup_payment_pending",
      to,
      subject: `Next steps for ${s.org_name}'s AI Leadership Assessment`,
      associationId: association.id,
      organizationId: orgId,
      content: {
        heading: "Thanks — your sign-up is confirmed",
        paragraphs: [
          `${s.org_name} is confirmed as a ${association.name} member and has been enrolled at the ${r.tier_label} rate of ${amount}.`,
          "Our team will contact you shortly about payment. As soon as it's arranged, your point person will receive an invitation to set up the assessment.",
        ],
        branding: association.branding,
      },
    });
  }
  for (const to of await platformAdminEmails()) {
    await sendEmail({
      template: "admin_payment_approval_needed",
      to,
      subject: `Payment approval needed: ${s.org_name} (${amount})`,
      associationId: association.id,
      organizationId: orgId,
      content: {
        heading: "A paid enrollment needs payment approval",
        paragraphs: [`${s.org_name} enrolled in ${association.name} at the ${r.tier_label} tier (${amount}).`],
        button: { label: "Review payment", url: `${env.siteUrl}/admin/organizations/${orgId}` },
      },
    });
  }
  return { kind: "enrolled_payment", orgName: s.org_name, amount };
}

/**
 * Give the point person portal access and send the invitation. Idempotent:
 * safe to call again (e.g. after a payment releases the hold).
 */
export async function onboardOrganization(orgId: string, actorId: string | null) {
  const db = createAdminClient();
  const { data: org, error } = await db
    .from("organizations")
    .select("id, name, association_id, status, point_person_name, point_person_title, point_person_email")
    .eq("id", orgId)
    .single();
  if (error) throw new Error(error.message);
  if (org.status !== "active" || !org.point_person_email) return;

  const userId = await ensureAuthUser(org.point_person_email, org.point_person_name);

  // Put the point person on the roster (as a report viewer, §7) so they only
  // need to review their own details. Role level/corporate are best guesses.
  await db.from("people").upsert(
    {
      organization_id: orgId,
      full_name: org.point_person_name || org.point_person_email,
      title: org.point_person_title || "Point person",
      email: org.point_person_email.toLowerCase(),
      role_level: "senior_leader",
      is_field: false,
      can_view_report: true,
      user_id: userId,
    },
    { onConflict: "organization_id,email", ignoreDuplicates: true },
  );
  const { data: existing } = await db
    .from("memberships")
    .select("id")
    .eq("user_id", userId)
    .eq("organization_id", orgId)
    .eq("role", "org_admin")
    .maybeSingle();
  if (existing) return;

  const { error: mErr } = await db
    .from("memberships")
    .insert({ user_id: userId, role: "org_admin", organization_id: orgId, created_by: actorId });
  if (mErr && mErr.code !== "23505") throw new Error(`Could not grant portal access: ${mErr.message}`);
  await logAudit({
    actorUserId: actorId,
    action: "organization.onboard",
    entity: "organizations",
    entityId: orgId,
    associationId: org.association_id,
    organizationId: orgId,
    after: { point_person_email: org.point_person_email },
  });

  const association = await loadAssociation(org.association_id);
  await sendEmail({
    template: "point_person_invite",
    to: org.point_person_email,
    subject: `Set up ${org.name}'s AI Leadership Assessment`,
    associationId: association.id,
    organizationId: orgId,
    createdBy: actorId,
    content: {
      preheader: "Your organization portal is ready.",
      heading: `Welcome, ${(org.point_person_name ?? "").split(" ")[0] || "there"}`,
      paragraphs: [
        `${org.name} is enrolled in the ${association.name} AI Leadership Assessment, and you've been named the point person.`,
        "In your organization portal you'll build the list of people to survey (including field and property teams), choose who can see the final report, and propose survey dates.",
        `Sign in with ${org.point_person_email} — we'll email you a secure one-time link. No password needed.`,
      ],
      button: { label: "Open your organization portal", url: `${env.siteUrl}/login?next=/org` },
      branding: association.branding,
    },
  });
}

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------
async function notifySubmitterPending(signupId: string, association: Association) {
  const db = createAdminClient();
  const { data: s } = await db.from("signups").select("org_name, submitter_name, submitter_email").eq("id", signupId).single();
  if (!s) return;
  await sendEmail({
    template: "signup_pending_review",
    to: s.submitter_email,
    subject: `We received ${s.org_name}'s AI Leadership Assessment sign-up`,
    associationId: association.id,
    content: {
      heading: `Thanks, ${s.submitter_name.split(" ")[0]}`,
      paragraphs: [
        `We received your sign-up for ${s.org_name}.`,
        `We couldn't automatically match it to the ${association.name} member list, so our team will confirm your membership — usually within two business days — and email you with next steps.`,
      ],
      branding: association.branding,
    },
  });
}

async function notifyReviewers(signupId: string, association: Association, why: "fuzzy" | "no_match" | "enrollment_closed") {
  const db = createAdminClient();
  const { data: s } = await db.from("signups").select("org_name").eq("id", signupId).single();
  const reason = {
    fuzzy: "it closely resembles a member but needs confirmation",
    no_match: "it wasn't found in the member list",
    enrollment_closed: "enrollment is full (the last pricing tier is capped)",
  }[why];
  const to = new Set([...(await platformAdminEmails()), ...(why === "enrollment_closed" ? [] : await associationAdminEmails(association.id))]);
  for (const email of to) {
    await sendEmail({
      template: "reviewer_signup_alert",
      to: email,
      subject: `Sign-up needs review: ${s?.org_name ?? "organization"} (${association.branding.shortName})`,
      associationId: association.id,
      content: {
        heading: "A sign-up needs review",
        paragraphs: [`${s?.org_name} signed up through ${association.name}, but ${reason}.`],
        button: { label: "Open the review queue", url: `${env.siteUrl}/admin/signups/${signupId}` },
      },
    });
  }
}

async function notifyDuplicate(
  association: Association,
  s: { org_name: string; submitter_name: string; submitter_email: string },
  r: EnrollResult,
) {
  if (!r.point_person_email || r.point_person_email === s.submitter_email) return;
  await sendEmail({
    template: "duplicate_signup_notice",
    to: r.point_person_email,
    subject: `Someone at your organization tried to sign up for the AI Leadership Assessment`,
    associationId: association.id,
    organizationId: r.organization_id,
    content: {
      heading: "A colleague tried to sign up",
      paragraphs: [
        `${s.submitter_name} (${s.submitter_email}) just tried to enroll "${s.org_name}" in the ${association.name} AI Leadership Assessment.`,
        "Your organization is already enrolled and you're its point person, so no new enrollment was created. You may want to reach out and add them to your roster.",
      ],
      button: { label: "Open your organization portal", url: `${env.siteUrl}/login?next=/org` },
      branding: association.branding,
    },
  });
}
