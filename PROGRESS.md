# Build progress

Overnight build started 2026-12-09. Phases per AGENTS.md §13.

| Phase | Status | Notes |
|---|---|---|
| 1. Foundation | ✅ Complete | Scaffold, DAIta Spark theme, auth (magic link + dev demo login), roles/memberships, RLS + 11 RLS tests, audit log, seed, portal shells, 23/23 smoke checks |
| 2. Association setup | ✅ Complete | Association create/edit, branding + logo upload, privacy thresholds, member DB import (CSV/XLSX, column mapping, history, search), pricing tier editor, association-admin invites, email outbox (safe mode), 18 RLS tests, 24 unit tests, browser E2E |
| 3. Sign-up funnel | ✅ Complete | `/join/[slug]` branded sign-up, membership matching (member ID / exact / fuzzy / domain), duplicate check, race-safe tier assignment, exception queue (super admin + association admin), templated rejection emails, payment hold + manual payment status, on-behalf sign-up, point-person invite; 26 RLS tests, 27 unit tests, 7 browser E2E |
| 4. Org portal | ✅ Complete | Org context + switcher, overview with next step/status/key dates, roster (add/edit sheet, report-viewer switches → portal access, bulk remove, CSV/XLSX upload with mapping/validation/duplicates), coverage widget with thresholds, survey-window proposal, launch-approval queue (rules engine built, OFF), org-admin add/hand-off; 31 RLS tests, 34 unit tests, 11 browser E2E |
| 5. Survey engine | ✅ Complete | Invitations with unguessable tokens (service-role only), mobile-first `/s/[token]` survey (one question per screen, save & resume, opt-out), responses stored apart from identity (HMAC key), scheduler (launch/invite/remind day 3, day 7, 2 days before close/close) via hourly Vercel Cron + admin overrides, k-anonymous progress dashboards for org + admin, roster freeze while live; **placeholder instrument**; 34 RLS tests, 38 unit tests, 16 browser E2E |
| 6. Reports | ✅ Complete | Draft auto-generated when a survey closes (**placeholder scoring** in server-only `lib/methodology`), k-anonymous breakdowns, consultant summary/recommendations/comment toggle, regenerate, release/withdraw (blocked while payment outstanding or survey open), release emails, org portal report view with print/PDF; 37 RLS tests, 42 unit tests, 17 browser E2E |
| 7. Association aggregates | ✅ Complete | Association snapshot from released reports only (equal weight per org; pooled breakdowns need ≥5 orgs and ≥5 people; no locations, comments or per-org values), DB-enforced visibility only at ≥ min org group size, auto-recompute on release/withdraw + console recompute, association portal stats + Results page, Super Admin preview; 40 RLS tests, 43 unit tests, 18 browser E2E |
| 8. Payments | ✅ Complete | Optional Stripe: hosted invoices + Checkout card links from the console, signed + idempotent webhook (`payment_events`), same payment transition as manual (paid releases hold + invites point person), never downgrades a paid org; works fully without Stripe keys; 88 unit + RLS/integration tests and 19 browser E2E in total |

## Final check (2026-12-10)
- Typecheck ✓ · Lint ✓ · Production build ✓ · Unit + RLS/integration tests **88/88** ✓ · Browser E2E **19/19** ✓
- Methodology code confirmed absent from browser bundles.
- Dev DB left clean (demo data only: IHG OA, Richardson Management Group + 14-person demo roster).

## What needs you
1. **Survey questions** (`lib/survey/instrument.ts`) and **scoring methodology** (`lib/methodology/index.ts`) — both are clearly-labeled placeholders.
2. **Resend** — verified daitaspark.com sending domain → `RESEND_API_KEY`, `EMAIL_FROM`; then set `EMAIL_SAFE_MODE=false` in production. Until then every email is recorded in Admin → Email outbox but not delivered (except to daitaspark.com once a key exists).
3. ~~Vercel deploy~~ **Done on Render (2026-12-10):** https://ai-assessment-36x6.onrender.com (web + hourly scheduler cron, both verified; uses the **dev** Supabase project). Before real users: **rotate** the dev `SUPABASE_SECRET_KEY` and `CRON_SECRET` (they were shown in a screenshot), and add the Render URL as Supabase **Site URL** once localhost is no longer the main target.
4. **Production Supabase project** — separate from dev; I'll need your go-ahead before touching it.
5. **Stripe** (optional) — keys + webhook per README.
6. Review the PROVISIONAL decisions in AGENTS.md §12 and §15 (e.g. survey dates in US Eastern time, reminders day 3/7/close-2, auto-approval off, comments hidden unless included).
