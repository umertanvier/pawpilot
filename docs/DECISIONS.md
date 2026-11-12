# PawPilot — Decision Log

> Format: **ID · Decision · Why · Status**. "Proposed" = awaiting owner approval. "Needs owner input" = I can't decide this for you.
> Date of entries: 2026-11-12 (Phase 0).

## A. Technology decisions (proposed)

| ID | Decision | Why | Status |
|---|---|---|---|
| D-001 | Keep the recommended stack exactly (Next.js, Expo/RN + Expo Router, TypeScript, Supabase, OpenAI, Expo Notifications, RevenueCat, GitHub, EAS) | It fits the product well; no strong reason to change | Proposed |
| D-002 | Monorepo with pnpm workspaces + Turborepo; shared packages for schemas, types, plan config, tokens, API client | One place for business rules across web/mobile/server | Proposed |
| D-003 | One REST API (`/api/v1`) in the Next.js app for all clients; Supabase Edge Functions for background jobs/webhooks; Supabase Queues (pgmq) + pg_cron for jobs | Fewer vendors (no separate queue service); clear separation | Proposed |
| D-004 | Styling: Tailwind (web) + NativeWind (mobile) from shared design tokens; Radix UI primitives on web; Lucide icons | Consistent look, accessible primitives | Proposed |
| D-005 | Supporting services: Resend (email), Upstash Redis (rate limits), Sentry (errors), Vercel (web hosting) | Low/no cost at start, good fit | Proposed |
| D-008 | Households as tenant; per-pet permission flags; sitter access enforced by DB time window at query time | Least privilege; expiry exact even if jobs are late | Proposed |
| D-009 | AI extraction stored separately and immutably; only owner-confirmed fields create records; provenance on every record | Master command safety rule | Proposed |
| D-011 | Reminders engine = RRULE + IANA timezone + local time, materialized occurrences with unique keys | Correct DST, no duplicate notifications | Proposed |
| D-012 | Calendar integration = private, revocable ICS subscription feed (read-only). No two-way Google/Outlook sync in v1 | Real integration at low complexity; two-way sync needs OAuth verification work | Proposed |
| D-014 | Shared reports are frozen snapshots of what the owner selected, not live views | Prevents later private edits leaking via an old link | Proposed |
| D-016 | AI models configurable per task (cheap model for classification/questions, mid-tier for extraction/assistant, escalate on validation failure). Final model IDs picked in Phase 3 from an evaluation on real documents | Cost control + accuracy; model line-ups change often | Proposed |
| D-017 | Downgrade never deletes data; over-limit items become read-only | Trust; avoids data loss surprises | Proposed |
| D-019 | Units default to US (lb, MM/DD/YYYY, USD) with kg option | US market | Proposed |
| D-020 | Emergency Pet Card free on every plan | Safety feature; good will | Proposed — your call |

## B. Decisions that need your input before or during the named phase

| ID | Question | Options & my recommendation | Needed by |
|---|---|---|---|
| **D-006** | **Where is the business legally registered, and how do we take payments on the website?** Your timezone suggests Pakistan. Stripe does not list Pakistan as a supported country for businesses. | (a) **Paddle** as merchant of record — Paddle lists Pakistan as a supported seller country and handles US sales tax; RevenueCat has a Paddle integration. *Recommended if the business is in Pakistan.* (b) Form a US company (e.g., LLC) and use Stripe — more paperwork, accountant needed. (c) Launch with app-store purchases only, add web billing later (web users would see "subscribe in the app"). Needs your situation + professional tax/legal advice. | Before Phase 8 (earlier is better) |
| **D-007** | Plus at $2.50/month — keep, or use a standard price point like $2.49 / $2.99? Annual prices? Free trial? | App Store and Google Play use set price tiers; I'll verify that exactly $2.50 is available. After store fees (15% for small developers), $2.50 nets ≈ $2.12 before AI and hosting costs — workable only with AI quotas. Suggest testing $2.99/mo and $24.99/yr, Family $5.99/mo and $49.99/yr, 7-day trial. | Before Phase 8 |
| **D-010** | **Financial Assistance Finder data source.** No reliable public API lists vet-assistance programs by ZIP. | (a) **Curated directory** in our database: national programs (e.g., those on the AVMA list) + state/local programs, each with source links and a last-verified date, maintained in an admin screen; users can report outdated info. *Recommended.* (b) Add Google Places search for "low-cost vet clinics" near the ZIP (real integration, costs per search, results labeled "found on Google Maps — not verified by PawPilot"). (c) AI web search — **not recommended** as a source shown to users (risk of invented or stale details); could only feed an internal review queue. | Before Phase 6 |
| **D-013** | Build web and mobile together each phase (Phase 9 = polish) instead of mobile mostly at Phase 9? | Recommended: together | Before Phase 1 |
| **D-015** | Visual direction from your reference image: adopt warm cream + caramel palette, rounded cards, pastel icon tiles, bottom tabs — but drop Shop/Services/Bookings/Training, drop "Good Health / Active & Happy" health-status badges (we don't assess health), use lb, dogs & cats only | Recommended as described | Before Phase 1 |
| **D-018** | Minimum ages: account holders 18+, invited household members 13+? | Recommended; avoids children's privacy law (COPPA) obligations | Before Phase 1 |
| **D-021** | Google Play developer account type: personal (requires 12 testers for 14 days before production) or organization (requires a D-U-N-S number for a registered business) | Depends on D-006 | Before Phase 9 |
| **D-022** | Where should code live? A GitHub repository under your account (private). Session currently has no GitHub connected, and your computer wasn't reachable | Create a free GitHub account and private repo `pawpilot`; connect it in Claude settings | Before Phase 1 |
| **D-023** | Product name & domain: "PawPilot" should be checked for trademark conflicts (USPTO search) and existing apps with the same name; buy a domain | I can do an initial search; a trademark attorney confirms | Before Phase 11 (ideally before branding work in Phase 1) |
| **D-024** | Malware scanning of uploads | Phase 10 decision (ClamAV on small server vs. scanning API) | Phase 10 |
