# PawPilot: notes for Claude

PawPilot is a US dog and cat care platform: a website (Next.js, `apps/web`) and iPhone/Android apps (Expo, `apps/mobile`) on one Supabase backend. It is a pnpm + Turborepo monorepo: Node 22 or newer, pnpm 10. The owner is **not a developer**: explain setup steps click by click, in plain words.

The work was built in phases 0–8 in a claude.ai session, then moved here. Read these before changing anything:
- `README.md`: layout and commands.
- `docs/FEATURE_CHECKLIST.md`: status of every requirement. Keep it updated.
- `docs/DECISIONS.md`: decisions D-001 to D-102.
- `docs/milestones/PHASE_8_REPORT.md`: the latest report.
- `docs/DEPLOY.md`: the free-hosting guide the owner is following now.

## Rules from the owner (verbatim; always in force)
- "Do not expose secrets"
- "No API keys in GitHub"
- "Never ask me to paste private API keys into chat"
- "Do not make expensive cloud or API purchases without my approval"
- "Do not deploy publicly, publish apps, or incur paid service charges without my approval"
- "Do not claim a task is complete without verifying it"

Also:
- No omitted features, mockups, dead buttons or fake production data.
- Each phase ends with a 9-point milestone report in `docs/milestones/`: implemented, works, tested, results, incomplete, known bugs, accounts needed, cost, next.
- Keys go only into the Supabase, Vercel, GitHub or Expo settings pages, never into the repo or the chat. `.env.local` is git-ignored; `.env.example` lists names only.

## Commands (from the repository root)
| Command | What it does |
|---|---|
| `pnpm install` | Install everything |
| `pnpm typecheck && pnpm lint && pnpm format:check` | Static checks |
| `pnpm test` | Unit tests plus API integration tests (needs a local PostgreSQL 16 with pgvector; it starts a throwaway database) |
| `pnpm test:db` | pgTAP database security tests (303) |
| `bash apps/web/e2e/run.sh` | Website end-to-end tests. It builds first; `E2E_SKIP_BUILD=1` reuses the build. |
| `bash apps/web/e2e/mobile-app-smoke.sh` | Phone screens in a phone-size browser |
| `pnpm --filter @pawpilot/mobile export:check` | iOS and Android bundles compile |

GitHub CI (`.github/workflows/ci.yml`) runs all of this on every push to `umertanvier/pawpilot` (private), including migrations on the real Supabase stack. It was all green at commit 4374447.

Two workflows are manual only:
- **Deploy database:** `check` does a dry run; `apply` pushes migrations to the live project.
- **Build Android test app:** an EAS preview APK.

## How the code is put together
- **API:**
  - `apps/web/src/app/api/v1/**`, using `apiRoute(opts, handler)`.
  - `withUser` runs queries as `authenticated` with JWT claims, so Row Level Security applies. `withService` is privileged.
  - postgres.js with `prepare: false`, which suits the Supabase transaction pooler.
  - `audit()` writes the activity history; `notifyUser()` sends notifications.
- **Database:**
  - `supabase/migrations` holds 20 migrations. RLS is on for all 77 tables.
  - The app relies on Supabase's default grants to `anon` and `authenticated`. Keep "Grant API access to new tables automatically" ON.
  - Plan limits are raised as `PLAN_LIMIT:` errors, which the API turns into 402.
- **Scheduler:** pg_cron + pg_net call `/api/internal/jobs` every minute (`Authorization: Bearer CRON_SECRET`). The URL and secret are read from Supabase Vault (`pawpilot_jobs_url`, `pawpilot_cron_secret`).
- **Billing:** RevenueCat is the only record of purchases (app_user_id = household id).
  - Webhook: `/api/v1/webhooks/revenuecat`.
  - Web checkout goes through Paddle via RevenueCat Web.
  - Prices are assumptions (D-007): Plus $2.99/month or $24.99/year; Family $5.99/month or $49.99/year; 7-day trial.
- **Sign-in links:**
  - `/auth/confirm` takes a token_hash or `?code=`. Supabase's standard-template "#token" links go to `/finish-link`.
  - `/auth/callback` handles OAuth.
- **Health check:** `/api/v1/health` reports auth, database, schema and jobs status, never values.
- **Shared logic** is in `packages/shared`, covering plans, billing, money, reports and safety copy. Design tokens are in `packages/design-tokens`.

## Where things stand (hand-off on 2026-12-22)
The owner is part-way through `docs/DEPLOY.md`:
- **Done:** Part 1. Supabase project `PawPilot` created on the Free plan.
  - Project ref `eqlguyqariwcbfqzdrdr` (not secret).
  - Data API, auto-grant and auto-RLS are all ON.
- **Next:** Part 2.
  1. The owner creates a Supabase access token.
  2. The owner adds GitHub repository secrets `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF` and `SUPABASE_DB_PASSWORD`.
  3. Run **Deploy database** with `check`, then with `apply`.
  - If a run is red, read its log with `gh run view <id> --log-failed`.
- **Then:**
  - Part 3: Vercel Hobby import, root `apps/web`, with the environment variables listed in DEPLOY.md.
  - Part 4: Auth URLs.
  - Part 5: Vault secrets for the scheduler.
  - Part 7: optional Android APK.
  - Each step makes the site public, so confirm the owner is ready first.
- **Facts for the owner:**
  - Vercel Hobby is non-commercial; paying customers need Vercel Pro ($20/month), with approval.
  - Supabase's built-in email only reaches the team's own addresses; other testers need custom SMTP (DEPLOY.md Part 6).

Still to do after deployment:
- **Phase 9:** device testing; icons and splash; permission explanation screens; notification actions; tablet layouts; accessibility. Needs Apple $99/year and Google $25, with approval.
- **Phase 10:** QA and security. RLS matrix, IDOR sweep, AI prompt-injection checks, accessibility, performance, admin MFA, OWASP ASVS L1.
- **Phase 11:** launch prep. Store listings, privacy labels, backups, monitoring, runbook.
- **Checklist clean-up:** about 80 rows in FEATURE_CHECKLIST.md say "Not started" but are already built; verify each before changing it.
