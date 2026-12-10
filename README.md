# AI Leadership Assessment Platform

Multi-tenant platform DAIta Spark uses to run AI Leadership Assessments for member organizations of associations (first: IHG OA). Product spec and agent working agreements: [AGENTS.md](AGENTS.md). Build status: [PROGRESS.md](PROGRESS.md).

**Stack:** Next.js 16 (App Router) · TypeScript · Tailwind v4 + shadcn/ui · Supabase (Postgres, Auth, RLS) · Resend · Vercel.

## Local development (Windows / macOS / Linux)

Prerequisites: Node 20+ and npm. No Docker needed; development uses the cloud **dev** Supabase project.

```bash
npm install
cp .env.example .env.local      # then fill in values (see comments in the file)
npx supabase login              # once per machine
npx supabase link --project-ref <dev-project-ref>
npm run db:push                 # apply migrations to the linked dev project
npm run db:seed                 # demo data: IHG OA, Richardson Management Group, demo users
npm run dev                     # http://localhost:3000
```

> PowerShell blocks `npx`/`npm` scripts by default. Run once:
> `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, or use `npx.cmd` / `npm.cmd`.

### Signing in during development
- **Real magic link:** `/login`. Supabase's built-in mailer only delivers to members of the Supabase team (jeff.eckard@daitaspark.com) and only a few per hour.
- **Demo users:** `/dev/login` (requires `ENABLE_DEV_LOGIN=true`; never available in production builds). Sign in as the Super Admin, the IHG OA association admin, Tom Stevens (point person) or Dana Richardson (report viewer).

### Scripts
| Command | What it does |
|---|---|
| `npm run dev` | Dev server |
| `npm run build` | Production build |
| `npm run typecheck` | Generate route types + `tsc` |
| `npm run lint` | ESLint |
| `npm run test:rls` | Row Level Security tests against the dev DB (rolled-back transactions; leaves no data) |
| `npm run test:unit` | Unit tests |
| `npm run db:push` | Apply new migrations to the linked project |
| `npm run db:types` | Regenerate `lib/supabase/database.types.ts` from the linked DB |
| `npm run db:seed` | Idempotent demo seed |
| `npx tsx scripts/dev/smoke.mts` | End-to-end smoke test against a running dev server |

### Database rules (see AGENTS.md §10)
- Every table: RLS enabled, policies + tests in the same change, and **explicit GRANTs**. This project does not auto-grant table access to API roles.
- Access helpers live in the non-exposed `private` schema.
- `audit_log` is append-only; admin-table changes are logged by triggers with the acting user.

## Deploying to Render (current host)
The repo includes a Render Blueprint, [render.yaml](render.yaml). It sets up the web app plus an hourly cron job that calls `/api/cron/survey`.
1. Render dashboard → **New → Blueprint** → connect GitHub `DaitaSpark/AI-Assessment` → branch `main`.
2. When Render asks for secrets, paste the values from `.env.local`: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, and `CRON_SECRET` (use the **same** `CRON_SECRET` on both services). Leave Resend/Stripe blank for now. Leave the cron job's `SITE_URL` blank until the web service has its URL.
3. After the first deploy, copy the web service URL (e.g. `https://ai-assessment.onrender.com`) into the cron job's `SITE_URL`.
4. Supabase dashboard → Authentication → URL Configuration: add `https://<render-url>/**` to **Redirect URLs** (keep the localhost entry).
5. The app reads its public address from Render automatically (`RENDER_EXTERNAL_URL`). Set `NEXT_PUBLIC_SITE_URL` only for a custom domain, then redeploy.

The `/dev/login` demo sign-in is never available on the hosted site. Sign in with a magic link at `/login`. Until Resend is set up, Supabase only emails members of the Supabase team.

## Deploying to Vercel (alternative)
1. vercel.com → **Add New → Project** → import `DaitaSpark/AI-Assessment`. Framework: Next.js (auto-detected).
2. **Environment variables**: copy every key from `.env.local` **except** `ENABLE_DEV_LOGIN` and `SUPABASE_DB_URL`. Set `NEXT_PUBLIC_SITE_URL` to the Vercel URL (e.g. `https://ai-assessment.vercel.app`).
3. Deploy.
4. Supabase dashboard → Authentication → URL Configuration: set **Site URL** to the Vercel URL and add `https://<your-vercel-domain>/**` to **Redirect URLs**.
5. Scheduled jobs (survey launch, invitations, reminders, close) run from the `vercel.json` cron (`/api/cron/survey`, hourly) and authenticate with `CRON_SECRET`. Note: Vercel's **Hobby** plan only allows daily crons — on Hobby change the schedule to `0 13 * * *` (daily, ~9 AM Eastern) or use the Pro plan for hourly. Super Admins can also press **Run scheduler now** on any launch page.

Before real users: set up **Resend** with a verified daitaspark.com sending domain (`RESEND_API_KEY`, `EMAIL_FROM`), configure Supabase Auth to send through Resend SMTP, and create a separate **production** Supabase project.

## Turning on Stripe (optional — manual payment status works without it)
1. Stripe dashboard (start in **Test mode**) → Developers → API keys → copy the **Secret key** into `STRIPE_SECRET_KEY`.
2. Developers → Webhooks → **Add endpoint**: `https://<your-site>/api/webhooks/stripe`, events `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `invoice.paid`. Copy the **Signing secret** into `STRIPE_WEBHOOK_SECRET`.
   - Local testing: `stripe listen --forward-to localhost:3000/api/webhooks/stripe` prints a temporary signing secret.
3. Restart / redeploy. On an organization awaiting payment, the console now offers **Send Stripe invoice** (Stripe emails a hosted invoice payable by card or bank) and **Email card payment link** (Stripe Checkout, valid 24 h). When Stripe confirms payment the organization is marked **Paid**, the hold is released and the point person is invited — exactly as if you'd set it by hand.

## What's placeholder until the owner supplies it
- **Survey questions** — `lib/survey/instrument.ts` (clearly labeled sample questions; bump `INSTRUMENT_VERSION` when replacing).
- **Scoring methodology** — `lib/methodology/index.ts` (server-only; placeholder 0–100 scoring and bands).
