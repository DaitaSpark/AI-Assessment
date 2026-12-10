# AI Leadership Assessment Platform — Product Spec & Agent Instructions

> This file is the source of truth for the product. AI coding agents (Codex, Claude Code) read it at the start of every session. Keep it updated as decisions are made. Status: **Draft v0.2 — 2026-12-10** (all 8 build phases implemented; survey instrument and scoring are placeholders).

## 1. What we're building

A multi-tenant web platform that our AI consulting firm uses to run **AI Leadership Assessments** for organizations (typically hotel ownership / management companies) at scale.

- Organizations reach us through **membership associations** (first: **IHG Owners Association — "IHG OA"**). Associations email thousands of members a sign-up link.
- Each member organization names a **point person**, who builds a **roster** of people to survey, schedules the survey, and later views the **assessment report** in their own organization portal.
- Our team is small, so the system must run **nearly automatically**: humans only handle exceptions (unverified sign-ups, paid-tier approvals, flagged launches).
- Associations later see **aggregate (anonymized) results** across their members — a key selling point.

The assessment methodology (survey design, scoring, report generation) may become the subject of a **process/methodology patent**. Keep the scoring/methodology logic isolated in its own module, and do not expose it publicly (see §10).

## 2. Hierarchy & roles

```
Platform (our firm)
 └── Association            (e.g., IHG OA)
      └── Member Organization (e.g., Richardson Management Group — fictitious)
           └── People (roster)
```

| Role | Who | Can do |
|---|---|---|
| **Super Admin** | Our consulting team | Everything. Configure associations, load member databases, set pricing tiers, work exception queues, approve paid sign-ups, mark payments, approve/override launches, release reports. |
| **Association Admin** | Association staff (e.g., IHG OA) | See their association only. Help verify sign-ups not found in the member database. View enrollment stats and **aggregate** results (subject to minimum group size). Never sees an individual organization's report. |
| **Organization Point Person** | Named at sign-up (e.g., Tom Stevens, tom.stevens@rmg.com) | Organization admin. Builds roster, sets who can view the report, proposes survey window, monitors response progress, views report when released. |
| **Report Viewer** | Roster members flagged "can view final report" (e.g., CEO, CFO, COO) | Log in to their organization portal and view the released report. Read-only. |
| **Participant** | Roster members | Receive survey invitations by email and complete the survey. No portal login. |

Notes:
- A person can hold more than one role (e.g., the point person is also a participant and a report viewer).
- Multiple point people / organization admins per organization: **open question** (§12).

## 3. End-to-end flow

### A. Association setup (Super Admin, once per association)
1. Create association (name, slug e.g. `ihg-oa`, branding: logo, colors, landing copy) and invite its Association Admin(s).
2. Upload **member database** (spreadsheet: CSV/XLSX). Used to verify sign-ups. Re-uploadable; keep import history.
3. Configure **pricing tiers** (see §5).
4. Get association landing/sign-up URL: `/join/{association-slug}` for the email campaign.

### B. Sign-up (self-serve, or Super Admin enters on behalf of an org)
5. Visitor lands on `/join/{slug}` → clicks Sign up.
6. Form: organization name, (optional member ID), submitter name/email/title, **point person** name/title/email (may be the submitter).
7. **Membership verification** against the association's member database (organization-level at minimum; see §4).
   - **Match** → continue.
   - **No match** → **Verification exception queue** (Super Admin + optionally Association Admin). Outcomes: Approve → continue; Reject → send polite, templated rejection email.
8. **Duplicate check**: if the organization is already enrolled in this association (match by normalized org name / member ID / email domain), do not create a duplicate. Show "Your organization is already enrolled — contact {point person}" and optionally notify the existing point person.
9. **Tier assignment**: determine the organization's enrollment sequence number within the association and assign the tier price (§5).
   - **Free** → continue.
   - **Paid** → status `awaiting_payment_approval`; Super Admin reviews, initiates payment (invoice or card, handled outside the app for now), then marks payment status. Release continues the flow.

### C. Organization onboarding (Point Person)
10. Point person receives an automatic invite email → verifies email (magic link) → gains access to the **Organization Portal**.
11. **Build roster** (§6): add people manually and/or via spreadsheet upload. Flag who may view the final report.
12. Portal shows live **representation coverage** (corporate vs. field, by location/region) and warns if field representation is too thin.
13. **Propose survey window** (start date, end date).
14. **Launch approval**: Super Admin approves in the console. Design for future **auto-approval rules** (min participants, min % field, start date ≥ N days out); anything failing rules goes to a review queue.

### D. Assessment
15. At start time, survey invitations go out automatically (unique tokenized link per participant). Automatic reminders. Survey closes at end time.
16. Progress dashboard for point person and Super Admin (response rate overall, by location, by role level).
17. Report generated (method: open question §12) → **released** to the organization portal (release control: open question).
18. Aggregates update for the association (only when minimum group size is met, §8).

## 4. Membership verification
- Minimum: verify the **organization** is in the association's member list.
- Store all columns from the imported spreadsheet (including any contact names/emails) so **person-level verification** can be added later without schema changes.
- Matching: normalize org names (case, punctuation, "LLC/Inc/Group" suffixes, "&" vs "and"). Use member ID if provided. Email domain as a secondary signal. Fuzzy matches above a threshold → exception queue with the suggested match shown to the reviewer, never auto-approved.
- Hotel ownership groups often have many legal entities (an LLC per property); expect messy data.

## 5. Pricing tiers (configurable per association)
- Ordered list of tiers per association: `{ order, label, max_orgs (integer or UNLIMITED), price_cents, currency }`.
- Example: Tier 1 first X orgs = $0; Tier 2 next Y orgs = $D; Tier 3 = $E, **unlimited**.
- Tier assignment is by **organization enrollment order within the association**, assigned at the moment the sign-up is accepted (verified). Must be race-safe (use a DB transaction / advisory lock or a sequence per association).
- The final tier should normally be UNLIMITED; if the final tier is capped and full, enrollment closes (show a friendly message, queue for Super Admin).

## 6. Payments
- **No card processor yet.** Do not block the build on payments.
- Each organization has `payment_status`: `not_required` | `awaiting_approval` | `invoice_sent` | `paid` | `waived`.
- For now, Super Admin sets status manually; `paid`, `waived`, or `not_required` releases the hold.
- Store `amount_due_cents`, `payment_method` (`invoice` | `card` | null), `invoice_number`, notes, and an audit trail.
- Later: Stripe Checkout/Invoices sets the same status via webhook. No other part of the app should need to change.

## 7. Roster
Fields per person (v1):
- Full name (required)
- Title / role (required)
- Email (required for now — see open question on field staff without email)
- **Role level**: executive / senior leader / manager / frontline (helps analysis)
- **Location / property** (free text or picklist of the org's locations)
- **Corporate vs. field** flag (required) — field/distributed representation is essential
- **Can view final report** (checkbox). Point person checked by default.
- Status: invited / opened / started / completed / bounced / opted out

Input methods: add one at a time; CSV/XLSX upload with column mapping, validation, and duplicate detection (by email).

Representation coverage widget: counts by corporate/field, location, role level; configurable warning thresholds.

## 8. Privacy, anonymity, aggregates
- Survey response anonymity model: **open question** (anonymous vs. confidential vs. attributed). Design the schema so responses can be stored separately from identity (a participant token links them; reporting never joins identity to answers unless the chosen model allows it).
- **Minimum group size (k-anonymity)**: never show a breakdown (by location, role level, etc.) or an association aggregate with fewer than N respondents / N organizations. Default N = 5 respondents for in-org breakdowns, N = 5 organizations for association aggregates. Configurable.
- Association Admins never see an individual organization's results.

## 9. Organization portal (what the point person and report viewers see)
- **Overview**: status, next step, key dates.
- **Roster** (point person only): manage people and report-viewer access.
- **Schedule** (point person only): propose survey window; see approval status.
- **Progress**: response rates by location / role level (respecting min group size).
- **Report**: visible once released; viewable by point person + flagged report viewers.

## 10. Security & multi-tenancy (non-negotiable)
- Every table carrying tenant data has `association_id` and/or `organization_id`.
- **Supabase Row Level Security on every table.** Access enforced in the database, not only the UI. Write RLS tests.
- Sensitive operations (verification, tier assignment, payment status, launch approval, report release) run **server-side only** (server actions / route handlers / database functions), never trusted from the client.
- Survey links: unguessable single-participant tokens; expiry; no login required for participants.
- Audit log of admin actions (who, what, when, before/after).
- Methodology/scoring logic lives in an isolated server-side module (`/lib/methodology` or a DB function), never shipped to the browser.
- Never commit secrets. Use `.env.local`; provide `.env.example`.

## 11. Tech stack
- **Next.js (App Router) + TypeScript + Tailwind CSS** (shadcn/ui for components)
- **Supabase**: Postgres, Auth (magic link), RLS, Storage (spreadsheet uploads, report files), scheduled jobs (pg_cron / Edge Functions) for launches, reminders, closes
- **Email**: Resend (transactional: invites, survey links, reminders, rejections) with templated emails per association branding
- **Hosting**: Render (see §15, 2026-12-10)
- **Payments (later)**: Stripe
- Migrations in `supabase/migrations`; seed data with the fictitious **IHG OA** association and **Richardson Management Group** (point person Tom Stevens, tom.stevens@rmg.com) for local dev.

### Route map (initial)
| Route | Audience |
|---|---|
| `/join/[associationSlug]` | Public landing + sign-up |
| `/s/[token]` | Participant survey (no login) |
| `/org` … | Organization portal (point person, report viewers) |
| `/association` … | Association admin portal |
| `/admin` … | Super Admin console (associations, member DB imports, tiers, exception queues, payments, launches, reports, audit log) |

### Core data model (initial sketch)
- `associations` (id, name, slug, branding, settings)
- `association_member_imports` (id, association_id, file, uploaded_by, row_count, created_at)
- `association_members` (id, association_id, import_id, org_name, normalized_name, member_id, email_domain, raw jsonb)
- `pricing_tiers` (id, association_id, sort_order, label, max_orgs nullable = unlimited, price_cents)
- `signups` (id, association_id, submitted fields, match_status, matched_member_id, review_status, reviewed_by, rejection_reason)
- `organizations` (id, association_id, name, member_ref, enrollment_seq, tier_id, amount_due_cents, payment_status, status)
- `people` (id, organization_id, name, title, email, role_level, location, is_field, can_view_report, user_id nullable)
- `memberships` (user_id, scope: platform/association/organization, scope_id, role)
- `assessments` (id, organization_id, proposed_start, proposed_end, approval_status, approved_by, status)
- `survey_invitations` (id, assessment_id, person_id, token, status, sent_at, reminded_at, completed_at)
- `survey_responses` (id, assessment_id, invitation_token_hash, answers jsonb) — kept separable from identity
- `reports` (id, assessment_id, status: draft/released, released_at, content/file)
- `audit_log` (id, actor_user_id, action, entity, entity_id, before jsonb, after jsonb, at)

## 12. Open questions (resolve before building the affected area)
> **PROVISIONAL defaults accepted 2026-12-09** (owner said "accept defaults" so the build could proceed). Each is a working answer, not a final one — revisit before launch. Code implementing them is marked `PROVISIONAL(§12.n)`.

1. Multiple point people / org admins per organization? Handoff if the point person leaves?
   → **PROVISIONAL:** multiple `org_admin`s allowed; Super Admin can reassign/hand off.
2. Field staff without company email — allow personal email, SMS, or QR/kiosk link?
   → **PROVISIONAL:** personal email allowed in v1; SMS / QR later.
3. Survey: one instrument for all, or tailored by role level?
   → **PROVISIONAL:** one instrument; responses tagged with role level.
4. Response anonymity model: anonymous, confidential, or attributed?
   → **PROVISIONAL:** **confidential** — answers stored apart from identity (token-hash link only), never shown individually, all breakdowns respect min group size (§8).
5. Report generation: fully automated, consultant-reviewed, or AI draft + consultant finalizes? Benchmarking across clients?
   → **PROVISIONAL:** system auto-generates a draft; our team reviews before release. No cross-client benchmarking yet.
6. Report release: immediate, or released by our team (e.g., after a debrief, or held for unpaid invoice)?
   → **PROVISIONAL:** released manually by Super Admin; blocked while payment is outstanding.
7. Can report viewers include people who don't take the survey (e.g., board members)?
   → **PROVISIONAL:** yes (roster person can be a report viewer without being a participant).
8. Do regular participants receive any summary / thank-you findings?
   → **PROVISIONAL:** thank-you only.
9. Who sets reminder cadence, close date, and minimum response rate — client or our team?
   → **PROVISIONAL:** our team sets defaults (reminders at day 3, day 7, and 2 days before close); Super Admin can override per assessment.
10. Exact auto-approval rules for survey launch (and when to turn them on).
    → **PROVISIONAL:** rules engine built but **off**; all launches go to the review queue.
11. Member verification at person level in addition to organization level?
    → **PROVISIONAL:** no — organization level only.

**Still genuinely open (owner must supply):** the survey instrument (questions) and the scoring methodology. Until then the app ships a clearly-labeled placeholder instrument and placeholder scoring in `lib/methodology`.

## 13. Build phases (suggested)
1. **Foundation**: Next.js + Supabase scaffold, auth, roles/memberships, RLS, audit log, seed data.
2. **Association setup**: Super Admin console for associations, member DB import, pricing tiers.
3. **Sign-up funnel**: `/join/[slug]`, verification, duplicate check, tier assignment, exception queue, rejection emails, payment hold + manual payment status.
4. **Org portal**: point-person onboarding, roster (manual + upload), report-viewer flags, coverage widget, survey window proposal, launch approval.
5. **Survey engine**: invitations, tokenized survey, reminders, close, progress dashboards. (Survey content TBD.)
6. **Reports**: generation + release flow; org portal report view.
7. **Association aggregates** with minimum group size.
8. **Payments**: Stripe integration.

## 14. Working agreements for AI agents
- Read this file first. If a task conflicts with it, stop and ask.
- Don't implement areas blocked by an open question (§12) — scaffold with clear TODOs instead.
- Every new table: RLS policies + tests in the same change.
- Small, reviewable commits. Update this file when a decision changes.
- Windows dev machine (PowerShell). Keep scripts cross-platform.

## 15. Implementation decisions log
- **2026-12-09** Supabase: one cloud **dev** project (`fqaytzgxepitzzaofazt`); no Docker/local stack. Migrations via `npx supabase db push --remote`. RLS tests run against the dev DB inside rolled-back transactions (`SUPABASE_DB_URL`). A separate production project comes later.
- **2026-12-09** Auth: magic link for everyone; accounts are pre-created (no public self sign-up of auth users — `shouldCreateUser: false`). First Super Admin seeded: jeff.eckard@daitaspark.com. No MFA for now.
- **2026-12-09** Email: Phase 1 uses Supabase's built-in mailer (only reaches Supabase team members) plus a **dev-only demo sign-in** (`/dev/login`, `NODE_ENV=development` + `ENABLE_DEV_LOGIN=true`). Resend (sending from a daitaspark.com address) is **required** before real users — app-generated email goes to an `email_outbox` table until `RESEND_API_KEY` is set.
- **2026-12-09** Branding: platform default = DAIta Spark (Manrope headings, DM Sans body, purple `#7932DC`, ink `#152347`, navy `#19234F`, magenta `#D72ABF`, blue `#1756D7`; logo in `public/brand/`). Association branding overrides per association.
- **2026-12-09** Next.js 16: `cacheComponents` is **off** — pages are per-user/per-tenant and render at request time; never cache tenant data. Auth session refresh lives in `proxy.ts` (Next 16's renamed middleware).
- **2026-12-09** Roles: `app_role` enum = `super_admin | association_admin | org_admin | report_viewer` (`org_admin` = point person). `memberships` has explicit `association_id` / `organization_id` columns with a check constraint matching role → scope. RLS helpers are SECURITY DEFINER functions in the non-exposed `private` schema.
- **2026-12-09** Audit: `audit_log` is append-only (triggers block update/delete/truncate) and populated by row triggers on admin-managed tables; semantic actions logged by server code.
- **2026-12-09** Design direction: **modern, iOS-like feel** across every portal. Use shadcn/ui on Tailwind, themed with the DAIta Spark brand tokens above. Specifically:
  - Rounded corners (cards ~16px, inputs/buttons ~10-12px), soft subtle shadows, generous white space, light grey grouped backgrounds with white cards (iOS "inset grouped" lists for settings and forms).
  - Prefer iOS-style controls: **Switch** toggles for on/off settings (e.g., "Can view final report"), **segmented controls** (ToggleGroup/Tabs) instead of small radio groups, **bottom sheets** on mobile (Drawer/vaul) and side sheets on desktop instead of full-page forms, **toast** confirmations (sonner) instead of alert pages.
  - Smooth, quick motion (150-250ms ease-out) for sheets, dialogs, and list changes; respect `prefers-reduced-motion`.
  - Mobile-first and touch-friendly (min 44px tap targets) — participants will mostly open survey links on phones, and the survey (`/s/[token]`) should feel like a native iOS app: one question per screen, large type, progress bar, sticky bottom "Next" button.
  - Clean status indicators (pill badges), skeleton loaders instead of spinners, empty states with a short helpful message and one clear action.
  - Dark mode supported via theme tokens (light is default).

- **2026-12-10** Org portal (Phase 4): roster lives in `people` (unique email per org; status/user_id are system-managed by trigger). "Can view final report" creates/removes a `report_viewer` membership (server-side sync). Survey windows go through `propose_assessment_window` / `review_assessment` RPCs only (no direct writes, so approval can't be self-granted). Launch auto-approval rules are evaluated and shown to the reviewer but **off** (§12.10). PROVISIONAL: survey dates are US Eastern; opens 9:00 AM on the start date, closes 11:59 PM on the end date; window ≤ 90 days. Roster is frozen while a survey is live. Super Admin can add org admins and hand off the point-person role (§12.1).
- **2026-12-10** Survey engine (Phase 5): `survey_invitations.token` (256-bit, URL-safe) is readable only by the service role (column grants). `survey_responses` has no identity columns: rows are keyed by `respondent_key` = HMAC(`SURVEY_KEY_SECRET`‖`CRON_SECRET`, token) and carry only grouping tags (role level, corporate/field, location) copied at submission; no portal user can read responses. Progress comes from `assessment_progress()`, which merges/hides groups below `minRespondentGroupSize`. Scheduler = `lib/survey/engine.ts` (launch → invite → remind → close), run hourly by Vercel Cron at `/api/cron/survey` or on demand by a Super Admin. Placeholder instrument in `lib/survey/instrument.ts` (questions only; scoring stays in `lib/methodology`). Participants can save and resume, and opt out.
- **2026-12-10** Reports (Phase 6): `reports` (one per assessment) store generated `content` JSON plus consultant-written `executive_summary` / `recommendations` / `show_comments`. Drafts are generated by `lib/report/service.ts` → `lib/methodology` (placeholder scoring) when the scheduler closes a survey. Org members can read a report only when `released`; association admins never. Release/withdraw only via `set_report_release()` (Super Admin; requires closed survey and payment `paid`/`waived`/`not_required`). Open-text comments are hidden from the org unless the consultant includes them, and never included with fewer than k responses.
- **2026-12-10** Association aggregates (Phase 7): `association_aggregates` holds one snapshot per association, recomputed server-side (`lib/aggregates/service.ts` → `generateAggregateContent` in `lib/methodology`) from organizations whose latest report is released; recomputed on every release/withdraw. Each organization is weighted equally; pooled role-level / corporate-field groups appear only with ≥ `minOrgGroupSize` orgs and ≥ `minRespondentGroupSize` people; no locations, comments or per-organization values. RLS shows the snapshot to association admins only when `org_count >= min_org_group_size`. `association_stats()` gives association admins counts only.
- **2026-12-10** Payments (Phase 8): Stripe is optional (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`). Super Admin can send a Stripe-hosted invoice (sets `invoice_sent`) or email a Checkout card link. `/api/webhooks/stripe` verifies the signature, records each event once in `payment_events` (idempotency + audit), and on `checkout.session.completed` / `invoice.paid` calls `apply_provider_payment()` (service role only) → the same `private.apply_payment_status` transition as manual updates; a paid org is never downgraded by a late event; releasing the hold invites the point person. No other part of the app knows about Stripe.
- **2026-12-10** Hosting: **Render** instead of Vercel (owner already has Render set up). `render.yaml` Blueprint defines a Node web service (region `ohio`, next to Supabase us-east-2) and an hourly cron job that `curl`s `/api/cron/survey` with `CRON_SECRET`. `env.siteUrl` falls back to `RENDER_EXTERNAL_URL` when `NEXT_PUBLIC_SITE_URL` is unset. `vercel.json` is kept but unused. For now the hosted app points at the **dev** Supabase project.
- **2026-12-10** Entry points: home page main button = **Register your organization** → `/join` (lists active associations; redirects straight to `/join/{slug}` when only one is open); **Sign in** is the secondary link. Every `/join/{slug}` page and the login page link to each other ("Already registered? Sign in" / "New here? Register your organization"). An organization in several associations registers separately through each one. Keep §15 entries **above** the `BEGIN:nextjs-agent-rules` marker: `next dev` rewrites everything inside that block.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
