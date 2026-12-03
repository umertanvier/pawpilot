# PawPilot

Your pet's entire care life, under control. Website (Next.js), iPhone and Android apps (Expo), one Supabase backend.

> Planning documents live in [`docs/`](docs/README.md). Progress per requirement: [`docs/FEATURE_CHECKLIST.md`](docs/FEATURE_CHECKLIST.md). Latest milestone: [`docs/milestones/PHASE_8_REPORT.md`](docs/milestones/PHASE_8_REPORT.md). Selling subscriptions: [`docs/BILLING_SETUP.md`](docs/BILLING_SETUP.md). Putting it online (free): [`docs/DEPLOY.md`](docs/DEPLOY.md).

## Repository layout

```
apps/web        Next.js website + API (/api/v1)
apps/mobile     Expo app for iOS and Android
packages/shared        validation schemas, plan limits, permissions, safety copy, money, vet-bill and report logic, help articles
packages/design-tokens colors, type, spacing (with contrast tests)
supabase/       database migrations, security tests, email templates, config
docs/           product, architecture, database, security, API, plan, decisions
```

## Commands (run from the repository root)

| Command | What it does |
|---|---|
| `pnpm install` | Install everything |
| `pnpm dev:web` | Website at http://localhost:3000 |
| `pnpm dev:mobile` | Start the mobile app (Expo) |
| `pnpm typecheck` / `pnpm lint` / `pnpm format:check` | Code checks |
| `pnpm test` | Unit tests + API integration tests (starts a throwaway local Postgres) |
| `pnpm test:db` | Database security tests (Row Level Security, pgTAP) |
| `bash apps/web/e2e/run.sh` | Website end-to-end tests (build first: `pnpm --filter @pawpilot/web build`) |
| `pnpm --filter @pawpilot/mobile export:check` | Confirms the iOS and Android bundles compile |
| `bash apps/web/e2e/mobile-app-smoke.sh` | Builds the phone app for the browser and opens every Pet Wallet, Vet Bill Rescue, report, checklist, search and privacy screen in a phone-size browser, including the emergency card with no connection (catches crashes; not a substitute for a real phone) |

Local tests need PostgreSQL 16 with pgTAP (`apt install postgresql-16 postgresql-16-pgtap`). They never touch a real Supabase project.

## Configuration

Copy `.env.example` → `apps/web/.env.local` (and the `EXPO_PUBLIC_*` lines → `apps/mobile/.env.local`) on your own computer and fill in values from your provider dashboards. Never commit real values; never paste secret keys into chat.
