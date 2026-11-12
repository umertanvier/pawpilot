# PawPilot — Implementation Plan & Roadmap

> **Status:** Phase 0 draft for owner review · **Date:** 2026-11-12
> Phases follow master command §29. Each phase ends with tests + a 9-point milestone report + **your approval** before the next phase starts.

---

## 0. Plain-English roadmap

| Phase | What you'll have at the end | Your involvement |
|---|---|---|
| **0 — Planning** (now) | These documents | Review, answer the open decisions, approve |
| **1 — Foundation** | Empty-but-real website + phone app you can sign up and log into; secure database; design system | Create GitHub + Supabase accounts (I'll guide click-by-click); install a phone test app |
| **2 — Pets** | Add/edit pets, onboarding, dashboard, navigation on web and phone | Try it, give feedback |
| **3 — Documents & AI** | Upload paperwork, AI reads it, you review and confirm, duplicate warnings, AI assistant | Create OpenAI account with a spending cap; give me ~20–30 real (personal info removed) vet documents for testing |
| **4 — Health & care** | Timeline, meds, vaccines, preventive care, calendar, reminders, push notifications | Apple Developer account needed for iPhone push testing |
| **5 — Household** | Invite family, permissions, tasks, responsibility matrix, Sitter Mode, handover report, activity log | Invite a friend to test |
| **6 — Money** | Pet Wallet, insurance, claim packs, Vet Bill Rescue, assistance finder & organizer, cost forecast | Decide directory approach; help verify assistance listings |
| **7 — Reports & extras** | Vet Visit Prep, Health Passport, Emergency Card, checklists, smart search, Lost Pet pack, exports | Review checklist wording (ideally with a vet) |
| **8 — Subscriptions** | Free/Plus/Family plans live in sandbox on web, iOS, Android | RevenueCat + store + web payment accounts |
| **9 — Mobile completion** | Polished native experience, camera, deep links, offline emergency card | Test on your own phones |
| **10 — QA & security** | Full regression, security & accessibility review, fixes | Run through manual test scripts with me |
| **11 — Launch prep** | Production deploy (with your approval), store submissions prepared | Domain, legal review, store listings, final approval |

**Proposed sequencing change (needs your OK — decision D-013):** the master command lists "Mobile completion" as Phase 9. I propose building **each feature on web and mobile in the same phase** (sharing logic), and using Phase 9 for native polish and device-specific features. This avoids a big mobile catch-up at the end and lets you test on your phone from Phase 1.

---

## 1. How each phase is run

1. **Plan check** — confirm scope from FEATURE_CHECKLIST; list owner actions/accounts needed.
2. **Database first** — migration + RLS policies + pgTAP tests for new tables.
3. **Shared logic** — Zod schemas, types, permission helpers, plan config in `packages/shared`.
4. **API** — route handlers + services + integration tests (including cross-household IDOR tests).
5. **UI** — web and mobile screens with loading/empty/error/success states; accessibility checks.
6. **E2E** — Playwright (web) and Maestro (mobile) for the phase's key journeys.
7. **Update FEATURE_CHECKLIST.md** statuses honestly.
8. **Milestone report** (9 points): implemented · works · tested · results · incomplete · known bugs · accounts/credentials needed · expected cost · next milestone.
9. **Owner approval** to proceed.

**Definition of done (per feature):** UI + backend + database + permissions + validation + error handling + tests all working → "Verified complete".

---

## 2. Phase details

### Phase 1 — Foundation
**Build**
- Monorepo (pnpm + Turborepo), TypeScript strict, ESLint/Prettier, `.env.example`, `.gitignore`, gitleaks pre-commit.
- `apps/web` (Next.js) with marketing shell (landing draft, pricing draft, privacy/terms placeholders **clearly marked draft — not published**), auth pages, signed-in shell (sidebar shows only shipped modules).
- `apps/mobile` (Expo + Expo Router) with auth screens, tab shell, SecureStore session, EAS profiles (development/preview/production).
- `packages/shared`, `api-client`, `design-tokens`, `ui-web`, `ui-native` (Button, inputs, Card, Toast, Modal/Sheet, Skeleton, EmptyState, ErrorState, ConfirmDialog, DataTable/list).
- Supabase local (CLI + Docker) and cloud dev project; migrations 0001–0008 (extensions, enums, profiles, households, members, pet_permissions, RLS helpers, audit_logs, subscriptions/plan_definitions/entitlements, support_requests, storage buckets & policies).
- Auth: email sign-up + verification, login, logout, forgot/reset, session refresh, Google & Apple sign-in, re-auth endpoint, auth rate limits, account security page, profile edit, privacy prefs, account deletion request flow (purge job completed in Phase 10 tests), contact support form.
- API foundation: error format, Zod validation, request IDs, rate limiting (Upstash), audit helper, plan-limit helper reading `plan_definitions`.
- Sentry on web, mobile and functions. GitHub Actions CI: install → lint → typecheck → unit → `supabase db reset` + pgTAP → Playwright smoke.
**Tests:** T-AUTH-01…07, RLS baseline (anonymous denied, cross-household denied for profiles/households/members), token contrast test.
**Owner actions:** GitHub account + repo; Supabase account + dev project; install Expo Go/dev build on phone; (optional now) Google Cloud OAuth client; Apple Developer account needed for Sign in with Apple on device — can be deferred to Phase 4 (web flow tested first).

### Phase 2 — Pet management
Onboarding wizard (skippable, resumable) · pets CRUD incl. photo upload (re-encoded) · contacts (vets) · archive/delete · weights · per-pet dashboard shell · main dashboard with real-data cards only · web sidebar & mobile tabs · pet-level permissions enforced (owner only for now; members in Phase 5) · plan limit `max_pets` enforced from config.
**Tests:** T-PET-01…05, IDOR tests on `/pets/:id`, E2E onboarding.

### Phase 3 — Documents & AI
Upload intents, resumable uploads with progress, magic-byte validation, private storage, thumbnails, duplicate detection (hash + perceptual + metadata) with compare/keep/remove UI · Care Inbox (search, filters, sort, preview, download, rename, categorize, archive, delete, upload history) · pgmq queue + worker · OpenAI classification & extraction with structured outputs, per-field confidence, validation, retries, cancellation, plain-English failures · review screen (side-by-side) · confirm → records RPC (creates health records / meds / vaccines / expenses-as-pending until Phase 6 tables exist — **see note**) · AI usage logging, quotas, rate limits, spend circuit-breaker · document chunks + embeddings · AI Paperwork Assistant (streaming, citations, safety pre/post checks) · camera multi-page scan on mobile.
**Note:** extraction schemas cover all fields in M04 now; "create records" targets are enabled as each destination module ships (meds/vaccines in Phase 4, expenses in Phase 6). Until then, confirmed values are saved on the extraction and offered again when the module ships ("You have 3 confirmed items ready to add to Medications"). Nothing is dropped.
**Tests:** T-DOC-01…10, T-AI-01…07 (with an evaluation set of real anonymized documents + adversarial injection docs), quota tests.
**Owner actions:** OpenAI account, project, **hard monthly budget** (suggest $10 during development); provide sample documents (remove names/addresses/card numbers).

### Phase 4 — Health & care
Health timeline (unified, provenance badges, filters, search, edit history, export) · medications (verbatim dosage/frequency, schedules with multiple daily times, refills, discontinue) · medication logs separate from reminder status · adherence history + export · vaccinations (next-due only owner/confirmed) · preventive care (owner-chosen recurrence) · appointments · calendar (day/week/month, filters, recurring with this/following/all edits, DST-safe) · reminders engine + occurrences + dispatch + quiet hours + snooze + dedupe + missed detection · notification center (in-app), push (Expo), email (Resend) · notification preferences · ICS feed.
**Tests:** T-MED-01…08, T-CAL-01…09 (DST tests for `America/New_York` March/November transitions; timezone change of user), push receipt handling.
**Owner actions:** Apple Developer Program ($99/yr) to test iPhone push & Sign in with Apple on device; Firebase project for Android push (free); Resend account + domain DNS records (needs a domain — can use a cheap one now or delay emails to Phase 11 using Resend test mode).

### Phase 5 — Household & caregivers
Invitations (email + link, expiry, revoke, resend), acceptance flow (deep link), roles & templates, per-pet permission editor, member removal, ownership transfer · care tasks (types, due dates, recurrence, instructions, notes, photo proof), assignments, completions · responsibility matrix (unassigned & overlap highlighting) · Sitter Mode (create, visible sections, instructions, tasks, review, revoke, auto-expiry, sitter UI) · handover report (edit, preview, PDF, share link with expiry) · share-link infrastructure · activity/audit feed UI.
**Tests:** T-HH-01…08, sitter window pgTAP (before/during/after/revoked), T-EXP-04, share-link expiry/revocation tests.

### Phase 6 — Financial features
Expense categories, expenses (manual + from confirmed invoices), Pet Wallet dashboard (monthly/yearly/category/pet, ranges, search, reports CSV/PDF, actual vs estimated) · insurance policies & claims (manual status) · Claim Pack Builder (pdf-lib merge, cover/checklist/index) · Vet Bill Rescue: estimates & items with confirmation, plain-English explanation, estimate-vs-invoice diff, comparison (2–4), question generator, assistance directory + ZIP search + issue reporting + admin curation screens, application organizer + pack export, financial planning (out-of-pocket) · cost forecast.
**Tests:** T-FIN-01…08, safety eval for bill explanations (no fraud/unnecessary/guarantee language), directory "never invent" test (results only from DB).
**Owner actions:** decision D-010; review/verify initial assistance listings (I will research and pre-fill candidates with source links; a human confirms each before it's marked verified).

### Phase 7 — Reports & additional features
Vet Visit Prep · Health Passport (+ share links) · Emergency Pet Card (+ PDF/PNG, offline bundle) · life-stage checklists (6 templates) · Smart Search (keyword + semantic + natural-language filters) · Lost Pet pack (flyer + link with re-auth & privacy warnings) · data export (ZIP) · help center content.
**Tests:** T-EXP-01…07, search authorization tests, export completeness test.

### Phase 8 — Subscription & monetization
Verify current Apple/Google/payment-provider rules again → RevenueCat project, products & entitlements → mobile paywall, purchase, restore → web checkout & customer portal (provider per D-006) → webhooks → entitlement sync → plan settings UI (upgrade, downgrade, cancel, renewal info) → grace period & expiration handling → downgrade read-only behavior → usage page.
**Tests:** T-SUB-01…09 using store sandboxes & provider sandbox; tamper tests.
**Owner actions:** App Store Connect agreements (Paid Apps agreement, tax & banking), Google Play Console payments profile, RevenueCat account, web payment provider account, product IDs creation (step-by-step guides provided then).

### Phase 9 — Mobile completion
Native polish (haptics, gestures, large titles iOS, Material back behaviour Android), camera scanner quality, permission rationale screens, universal links/App Links, push categories & actions ("Mark given" from the notification), offline emergency info hardening, background/foreground lifecycle, tablet layouts, app icons & splash, accessibility (VoiceOver/TalkBack, font scaling).
**Tests:** Maestro suites on iOS simulator + Android emulator; manual device scripts on owner's phones; EAS internal distribution builds.

### Phase 10 — QA & security
Full regression · complete RLS matrix tests · API IDOR sweep · AI safety & injection eval · accessibility audit (axe + manual screen reader) · performance (Lighthouse, query plans, load test of dispatch job) · subscription tests · data deletion/export end-to-end · malware-scanning decision (R-09) · MFA for admins · OWASP ASVS L1 checklist · fix all critical/high issues.

### Phase 11 — Deployment & launch preparation (nothing public without your approval)
Production Supabase (Pro), Vercel Pro, domain + DNS + email authentication (SPF/DKIM/DMARC), production env vars, backups + weekly off-site dump, monitoring/alerts, incident runbook · app icons, splash, screenshots, store descriptions, privacy labels/data safety form, demo reviewer account · privacy policy & terms (lawyer review) · support email & help center · TestFlight + Play closed testing (12 testers × 14 days if personal Play account) · App Store & Play submissions **prepared**, submitted only on your go-ahead · post-launch checklist.

---

## 3. Testing strategy

| Layer | Tool | What | When |
|---|---|---|---|
| Unit | Vitest | schemas, permission helpers, recurrence/DST, money math, plan limits, safety filters | every PR |
| Database | pgTAP (`supabase test db`) | RLS per table × role × operation; triggers; RPCs | every PR |
| API integration | Vitest + local Supabase + MSW for external APIs | each endpoint: auth, authz, validation, errors, audit, IDOR | every PR |
| AI evaluation | custom harness, recorded fixtures in CI; live runs on demand | extraction accuracy per field, safety boundaries, injection resistance, citation correctness | CI (recorded) + before each release (live, small cost) |
| Web E2E | Playwright (+ axe) | key journeys, responsive viewports, accessibility | every PR (smoke), nightly (full) |
| Mobile E2E | Maestro | sign-in, add pet, scan/upload, confirm extraction, log dose, sitter view, purchase (sandbox) | per phase + nightly |
| Manual | scripts in `docs/test-scripts/` | push on real devices, camera, store purchases, deep links, offline | per phase |

**Fake data rule:** demo/seed data exists **only** in local development and automated tests, never in production. AI responses in CI come from recorded real responses (clearly fixtures), never presented to users.

---

## 4. CI/CD
- GitHub Actions on PR: lint, typecheck, unit, pgTAP, API integration, Playwright smoke, gitleaks, dependency audit, migration dry-run.
- On merge to `main`: deploy web to Vercel **preview/dev**, apply migrations to **dev** Supabase, EAS Update to dev channel.
- Production deploys and store submissions: **manual approval step by the owner** (GitHub environment protection).

---

## 5. Risks to schedule
Scope is very large for three platforms. Mitigations: shared packages, strict phase gates, no gold-plating, and the D-013 sequencing change. AI accuracy work (Phase 3) and payments/store setup (Phase 8, 11) involve external review timelines outside our control.
