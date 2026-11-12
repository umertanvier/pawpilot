# PawPilot — System Architecture

> **Status:** Phase 0 draft for owner review · **Date:** 2026-11-12
> Plain-English summary first, technical detail after. Decisions are logged in [`DECISIONS.md`](./DECISIONS.md).

---

## 0. Plain-English overview

Think of PawPilot as **one brain with three faces**:

- **The brain (backend)** is Supabase — a hosted service that gives us a PostgreSQL database (where all pets, records, reminders live), user login, private file storage (where uploaded PDFs/photos live), and small server programs ("functions") that run background jobs like reading documents with AI or sending reminders.
- **The three faces** are the website (built with Next.js), the iPhone app and the Android app (both built once with React Native + Expo). They all talk to the same brain, so a change on your phone shows up on the website.
- **Helpers** we connect to: OpenAI (reads documents, answers questions), RevenueCat (manages App Store / Google Play subscriptions), a web payment provider, Expo push service (phone notifications), an email service (emails), Sentry (crash reports).

The most important security idea: **the database itself enforces who can see what** (called Row Level Security). Even if an app screen had a bug, the database would still refuse to hand one family's data to another.

```
 ┌───────────┐  ┌───────────┐  ┌───────────┐
 │  Website  │  │ iOS app   │  │Android app│
 │ (Next.js) │  │ (Expo RN) │  │ (Expo RN) │
 └─────┬─────┘  └─────┬─────┘  └─────┬─────┘
       │  HTTPS + user's login token (JWT)   │
       ▼              ▼               ▼
 ┌─────────────────────────────────────────────┐
 │  PawPilot API  (Next.js route handlers,      │  ← business rules, plan limits,
 │  /api/v1/*, hosted on Vercel)                │    AI requests, PDF generation
 └─────┬───────────────────────────┬───────────┘
       │ user-scoped queries (RLS) │ privileged ops (service role, server only)
       ▼                           ▼
 ┌─────────────────────────────────────────────┐
 │ Supabase: Postgres + RLS · Auth · Storage   │
 │ · Queues (pgmq) · Cron (pg_cron) · Realtime │
 │ · Edge Functions (workers, webhooks)        │
 └──┬──────────┬───────────┬──────────┬────────┘
    ▼          ▼           ▼          ▼
 OpenAI    Expo Push    Email      RevenueCat ◄── App Store / Google Play
 (AI)      (APNs/FCM)   (Resend)   + web billing provider (Paddle or Stripe)
```

---

## 1. Technology stack

| Layer | Choice | Why |
|---|---|---|
| Language | **TypeScript** everywhere (strict mode) | One language for web, mobile, server; shared types |
| Monorepo | **pnpm workspaces + Turborepo** | Share code between web/mobile/server; fast cached builds |
| Website | **Next.js (App Router, latest stable)** + React Server Components | SEO for public pages, server rendering, API routes in same app |
| Web styling | **Tailwind CSS** driven by shared design tokens; **Radix UI** primitives for accessible dialogs, menus, tabs | Accessible by default; consistent tokens |
| Mobile | **React Native + Expo (latest SDK) + Expo Router** | Native apps for iOS/Android from one codebase; file-based routing like the web |
| Mobile styling | **NativeWind** (Tailwind for RN) with the same tokens | Same design language as web |
| Data fetching | **TanStack Query** (web + mobile) | Caching, retries, background refresh, offline persistence |
| Forms & validation | **React Hook Form + Zod** (schemas in `packages/shared`) | Same validation on client and server |
| Backend | **Supabase** (Postgres 15+, Auth, Storage, Realtime, Edge Functions, Queues/pgmq, pg_cron, pgvector) | Recommended stack; managed; RLS |
| API layer | **Next.js route handlers** under `/api/v1` (Node runtime) for business operations; **Supabase Edge Functions** for background workers, cron targets and webhooks | One API for all clients; long jobs off the request path |
| AI | **OpenAI API** (Responses API, structured outputs with JSON Schema, PDF/image inputs; embeddings for search) — models configurable | Recommended stack |
| PDF generation | **@react-pdf/renderer** (reports) + **pdf-lib** (merge uploaded PDFs into claim/application packs) | Runs server-side, no headless browser needed |
| Image processing | **sharp** (server) — re-encode, strip EXIF/GPS, thumbnails, perceptual hash | Safety + performance |
| Recurrence/time | **rrule** + **Luxon** (IANA timezones) | Correct DST handling |
| Push | **Expo Notifications** → Expo Push Service → APNs/FCM | Recommended stack |
| Email | **Resend** (transactional) + React Email templates; Supabase Auth emails sent via Resend SMTP | Cheap, good deliverability |
| Payments | **RevenueCat** (iOS/Android) + **web billing** via RevenueCat Web Billing integration with **Paddle** or **Stripe** (decision D-006) | Single entitlement source across platforms |
| Rate limiting | **Upstash Redis** (`@upstash/ratelimit`) for API; Supabase Auth built-in limits | Works on serverless |
| Monitoring | **Sentry** (web, mobile, edge functions) + Supabase logs + Vercel analytics | Error reporting |
| Hosting (web/API) | **Vercel** (Pro plan required for commercial production use) | Native Next.js hosting |
| Mobile builds | **EAS Build / EAS Submit / EAS Update** | Recommended stack |
| Testing | **Vitest** (unit/integration), **pgTAP** via `supabase test db` (RLS & SQL), **Playwright** (web E2E), **Maestro** (mobile E2E), **MSW** (mock external APIs in tests only) | See IMPLEMENTATION_PLAN §Testing |
| CI/CD | **GitHub Actions** | Lint, typecheck, tests, migrations check, preview deploys |

**No changes to the recommended stack.** (Phase 1 refinements: D-025 direct pooled Postgres access with RLS for the API, D-026 Cache Components off, D-027 mobile StyleSheet + tokens, D-028 self-hosted fonts.) Additions (Turborepo, Tailwind/NativeWind, TanStack Query, Zod, Resend, Upstash, Sentry, Vercel, pdf tools) fill gaps the master command left open. See `DECISIONS.md` D-001…D-005.

---

## 2. Monorepo structure

```
pawpilot/
├─ apps/
│  ├─ web/                     # Next.js website + API (/api/v1/*)
│  │  ├─ app/(marketing)/      # landing, pricing, privacy, terms, help, contact (public, SEO)
│  │  ├─ app/(auth)/           # sign-in, sign-up, verify, reset
│  │  ├─ app/(app)/            # signed-in product: dashboard, pets, inbox, ...
│  │  ├─ app/s/[token]/        # public share-link viewer (passport, handover, lost pet, vet prep)
│  │  ├─ app/api/v1/           # REST route handlers (thin: parse → authorize → call service)
│  │  └─ server/               # server-only: services, repositories, ai, pdf, billing
│  └─ mobile/                  # Expo app (iOS + Android)
│     ├─ app/(tabs)/           # Home, Pets, Inbox, Calendar, More
│     ├─ app/(auth)/ app/sitter/ app/pet/[id]/ ...
│     └─ src/ (offline store, push registration, camera scanner)
├─ packages/
│  ├─ shared/                  # Zod schemas, TS types, enums, plan config, permission helpers,
│  │                           #   date/recurrence utils, safety copy (disclaimers)
│  ├─ api-client/              # typed fetch client for /api/v1 used by web + mobile
│  ├─ design-tokens/           # colors, type scale, spacing, radius, shadows (JSON → Tailwind/NativeWind)
│  ├─ ui-web/                  # web component library (Radix + Tailwind)
│  ├─ ui-native/               # mobile component library
│  ├─ db-types/                # generated Supabase types (supabase gen types)
│  └─ config/                  # eslint, tsconfig, prettier presets
├─ supabase/
│  ├─ migrations/              # numbered SQL migrations (schema, RLS, functions, triggers)
│  ├─ functions/               # Edge Functions: process-document, dispatch-notifications,
│  │                           #   expire-access, revenuecat-webhook, billing-webhook,
│  │                           #   purge-deleted, materialize-occurrences, push-receipts
│  ├─ tests/                   # pgTAP tests (RLS, constraints, functions)
│  └─ seed.sql                 # LOCAL DEV ONLY demo data (never run in production)
├─ e2e/ (playwright) · mobile-e2e/ (maestro flows)
├─ docs/                       # these planning docs
├─ .github/workflows/          # CI
├─ .env.example                # every variable, no real values
└─ turbo.json · pnpm-workspace.yaml · package.json
```

**Layering rule (server):** `route handler → service (business rules, plan checks, audit) → repository (DB access) → Supabase`. UI never talks to OpenAI, RevenueCat secret APIs, or the service-role key.

---

## 3. Environments

| Env | Database | Web | Mobile | Payments | AI |
|---|---|---|---|---|---|
| **Local** | Supabase CLI (Docker) on developer machine | `localhost:3000` | Expo dev build / simulator | Sandbox | Real OpenAI with tiny budget **or** recorded fixtures in tests |
| **Development (cloud)** | Supabase project `pawpilot-dev` (Free tier) | Vercel preview deployments | EAS "development" & "preview" profiles | Store sandbox / Paddle sandbox | Separate OpenAI project key, hard monthly cap |
| **Production** | Supabase project `pawpilot-prod` (Pro tier) | Vercel production + custom domain | EAS "production" profile | Live | Separate key, budget alerts |

Secrets live only in: local `.env.local` (git-ignored), Vercel environment variables, Supabase function secrets, EAS secrets, GitHub Actions secrets. `.env.example` documents names only.

---

## 4. Authentication and sessions

- **Supabase Auth**: email + password (with email verification required before full access), Google OAuth, Sign in with Apple (native on iOS via `expo-apple-authentication`; web flow on Android/web).
- Web: `@supabase/ssr` with **HTTP-only secure cookies**; middleware refreshes sessions; CSRF protection via SameSite=Lax cookies + origin checks on mutating routes.
- Mobile: tokens stored in **expo-secure-store** (iOS Keychain / Android Keystore); auto refresh on app foreground; sign-out clears secure store, offline cache and push token registration.
- Access tokens: short-lived (1 hour default); refresh tokens rotate; "Sign out of all devices" revokes all refresh tokens.
- **Re-authentication** for sensitive actions: API requires a recent auth event (`auth.users.last_sign_in_at` or a re-auth nonce verified within 10 minutes) — see `SECURITY_PLAN.md`.
- Optional later: TOTP multi-factor (Supabase MFA) — included in security settings in Phase 10 if time allows (flagged "Not started" in checklist under M01 security settings).

## 5. Authorization model

```
User ──< household_members >── Household ──< Pets
                 │
                 └──< pet_permissions (per member × pet × capability flags)
                 └──  sitter_access (time window, revocation) for role = sitter
```
- **Every pet belongs to exactly one household.** A user can belong to several households (e.g., their own + one they pet-sit for).
- Roles: `owner`, `family`, `caregiver`, `sitter`. Role = default template; **effective permissions come from `pet_permissions` flags**: `can_view`, `can_view_health`, `can_view_documents`, `can_manage_documents`, `can_edit_records`, `can_complete_tasks`, `can_view_expenses`, `can_manage_expenses`, `can_view_insurance`, `can_manage_sharing`, `can_invite`.
- Owner always has all permissions. There is exactly one owner per household (ownership transferable).
- Postgres `SECURITY DEFINER` helper functions used by RLS policies:
  - `pp_is_household_member(household_id)`, `pp_household_role(household_id)`
  - `pp_has_pet_perm(pet_id, perm text)` → checks active membership **and** (for sitters) `now()` within `[starts_at, expires_at)` and `revoked_at is null`.
- Because sitter expiry is checked **at query time**, access ends exactly on time even if a scheduled job is late. A cron job additionally marks expired records and writes the audit/notification events.

## 6. Data flow patterns

1. **Reads (lists, details):** client → `/api/v1/...` → service uses a **user-scoped Supabase client** (the user's JWT) so RLS applies. For simple realtime views (notifications badge, document status), clients may subscribe via Supabase Realtime, still governed by RLS.
2. **Writes:** always via `/api/v1` so we can validate with Zod, check plan limits, write audit logs in the same transaction (via Postgres functions `rpc()` where multi-table atomicity is needed, e.g., "confirm extraction → create records").
3. **Privileged operations** (service-role client, server only): background processing, share-link resolution, webhooks, account deletion purge, notification dispatch, admin directory management.
4. **Files:** client asks API for an **upload intent** → API validates quota, returns a signed upload URL to a private bucket path `household/{hid}/pet/{pid}/{docId}/original` → client uploads with progress → client calls `complete` → server verifies the object (size, magic bytes, hash) → document row moves to `queued`. Downloads/previews via **signed URLs valid ≤ 5 minutes**, generated only after a permission check.

## 7. Document & AI processing pipeline

```
upload intent ─► signed upload ─► complete ─► validate (magic bytes, size, pages, decrypt check)
   ─► sanitize (images: re-encode + strip EXIF; PDFs: parse with pdf-lib, reject encrypted/JS-bearing if unparseable)
   ─► fingerprint (sha256, perceptual hash, later text hash) ─► duplicate check (warn, never delete)
   ─► enqueue (pgmq 'document_processing')  status=queued
worker (Edge Function, triggered by pg_cron every 30s + on-enqueue ping):
   ─► status=processing ─► check plan quota & reserve usage
   ─► OpenAI call #1 (cheap model): classify type + read text (PDF/image input) + identify pet candidates
   ─► OpenAI call #2 (extraction model): type-specific JSON Schema structured output with per-field
        {value, verbatim_source_text, page, confidence, needs_review_reason}
   ─► server-side validation (Zod): dates parse, totals ≈ sum(items)+tax−discount, pet match vs household pets,
        dosage/frequency kept verbatim, next-due only if explicitly present in text
   ─► store document_extractions (immutable version) + extracted text + embeddings (for search/assistant)
   ─► status=review_required (or failed with reason) ─► notify uploader
owner review UI ─► per-field confirm/correct/reject (extraction_review_events)
   ─► "Create records" RPC (single transaction): health_records, medications(+schedules), vaccinations,
        expenses, appointments, follow-up reminders — each with source_document_id
   ─► status=confirmed ─► audit log
```
- **Retries:** exponential backoff (3 attempts) for timeouts/5xx/429; permanent errors (unreadable, unsupported) → `failed` with plain-English reason ("The photo is too blurry to read — try retaking it in good light").
- **Cancellation:** user can cancel while `queued`/`processing`; worker checks a cancel flag between steps.
- **Prompt-injection defense:** document text is passed only as data inside clearly delimited input; system instructions state document content is untrusted; the model has **no tools** during extraction; outputs are schema-validated; any text resembling instructions is ignored and never executed. See `SECURITY_PLAN.md` §7.
- **Model choice:** configurable per task in `ai_model_config` (env/DB). Starting proposal: small/cheap model for classification & question generation, mid-tier model for extraction and assistant answers, with automatic escalation to a stronger model only when validation fails. Exact model IDs chosen at Phase 3 after a test set of ~30 real (owner-provided, anonymized) documents.
- **AI cost control:** per-plan monthly quotas (`plan_definitions`), per-user rate limit (e.g., 10 AI requests/min), `ai_usage_logs` with tokens + estimated cost, global daily spend circuit-breaker (pauses AI features with a friendly message if exceeded), max pages per document, OpenAI project-level hard budget.

## 8. AI Pet Paperwork Assistant (retrieval-augmented)

1. User asks a question in the context of a pet (or "all my pets").
2. Server builds an **authorized evidence set**: runs the search **as the user** (RLS) over `document_chunks` (pgvector similarity + full-text) and structured records (meds, vaccines, weights, visits) for pets where the user has the relevant permission. Documents with `failed`/`processing` status are excluded and listed as "not readable yet".
3. Model receives: safety system prompt + evidence blocks (each with an ID, provenance: `confirmed`, `owner_entered`, `ai_unconfirmed`) + question. No tools, no browsing.
4. Structured output: `{answer_markdown, citations:[evidence_id], uncertainty_notes, emergency_detected:boolean, refused_medical:boolean}`; server verifies every citation ID belongs to the evidence set and renders links.
5. **Safety layer:** pre-check classifier for emergencies (keyword + model flag) → shows emergency banner with saved emergency vet; post-check rejects outputs that contain dosing changes, diagnoses, or "unnecessary" language (pattern + model-graded check) and replaces with safe wording.
6. Conversations stored (`assistant_conversations`, `assistant_messages`) per user; deletable; included in data export.

## 9. Design system

### 9.1 Color tokens (inspired by the owner's reference mockup)
| Token | Light | Dark | Use |
|---|---|---|---|
| `bg` | `#FBF7F2` (warm cream) | `#1A1612` | App background |
| `surface` | `#FFFFFF` | `#24201B` | Cards |
| `surface-muted` | `#F4EDE4` | `#2E2822` | Chips, inputs |
| `primary` | `#9E6236` (caramel) | `#D39A6A` | Buttons, active tab, links |
| `primary-strong` | `#8A5428` | `#E4B48A` | Pressed/hover, text on cream (AA) |
| `on-primary` | `#FFFFFF` | `#1A1612` | Text on primary |
| `text` | `#2B2118` | `#F5EEE6` | Body text |
| `text-muted` | `#6E6257` | `#B9AC9F` | Secondary text (≥ 4.5:1 on bg) |
| `border` | `#E8DED2` | `#3A332C` | Dividers |
| `tile-mint` / `tile-sky` / `tile-peach` / `tile-lavender` | `#E6F4EE` / `#E7F0FB` / `#FCEEDD` / `#EEEAFB` | dark variants at 18% | Category icon tiles |
| `success` | `#2A7453` | `#5FC79A` | Confirmed, completed |
| `warning` | `#B26A00` | `#F2B45A` | Needs review, due soon |
| `danger` | `#B3261E` | `#F2867E` | Overdue, destructive, emergency |
| `info` | `#2D6CB5` | `#7FB1EE` | AI-extracted badge |
All text/background pairs verified for WCAG AA contrast in Phase 1 (automated token contrast test).

### 9.2 Typography
- Font: **Plus Jakarta Sans** (headings & UI) — friendly geometric, close to the mockup; system fallback. Numbers use tabular figures in tables/money.
- Scale (px / line-height): Display 32/40 · H1 26/34 · H2 21/28 · H3 18/24 · Body 16/24 · Body-sm 14/20 · Caption 12/16. Mobile respects Dynamic Type / font scaling (up to 200% without layout breakage on key screens).
### 9.3 Spacing, radius, shadows, icons
- Spacing scale 4-based: 4, 8, 12, 16, 20, 24, 32, 40, 48, 64. Page gutter 16 (mobile) / 24 (tablet) / 32 (desktop).
- Radius: sm 8 · md 12 · lg 16 · xl 24 · pill 999 (buttons are pill-shaped like the mockup CTA).
- Shadows: `card` 0 1 2 rgba(43,33,24,.04), 0 4 16 rgba(43,33,24,.06); `raised` for sheets/modals.
- Icons: **Lucide** (web: lucide-react; mobile: lucide-react-native), 1.75 stroke, inside pastel rounded tiles for categories.
### 9.4 Components (built once per platform, same API names)
Button (primary, secondary, ghost, destructive; sizes; loading) · IconButton · TextField/TextArea/Select/Combobox/DatePicker/TimePicker/Switch/Checkbox/Radio/SegmentedControl · Card · PetAvatar · StatChip · ProvenanceBadge (Confirmed / Owner-entered / AI-unconfirmed) · ConfidenceIndicator · StatusPill (due soon / overdue / done) · DataTable (sortable, paginated, responsive → cards on mobile) · Tabs · Sidebar/TopBar (web) · BottomTabBar (mobile) · Modal/Sheet · ConfirmDialog (destructive requires typed confirmation where data loss) · Toast · Skeleton · EmptyState (illustration + one primary action) · ErrorState (plain message + retry + support link) · UploadDropzone/ProgressList · DocumentViewer (PDF/image with page thumbnails) · Timeline · CalendarDay/Week/Month · Matrix grid · Disclaimer banner · Emergency banner.
### 9.5 States
Every data view implements: **loading** (skeletons matching layout), **empty** (helpful first action, no fake data), **error** (what happened + retry), **success** (toast or inline confirmation), **offline** (mobile banner, cached data marked "last synced").

## 10. Notifications architecture
- `reminders` define *what* and *recurrence* (RRULE + IANA tz + local time). A job **materializes occurrences** 14 days ahead into `reminder_occurrences` (unique on `reminder_id, scheduled_for`) — this is how medications, preventive care, tasks and appointments become concrete alerts.
- `pg_cron` every minute → `dispatch-notifications` Edge Function: selects due occurrences (`FOR UPDATE SKIP LOCKED`), applies user preferences, quiet hours (in user's tz), snooze, plan rules → creates `notifications` rows (in-app) + `notification_deliveries` (push/email) with a unique `dedupe_key` → sends via Expo Push API / Resend → stores tickets → `push-receipts` job checks Expo receipts and records delivery status (feeds adherence history "delivery status where available").
- Device tokens in `push_tokens` (per device, invalidated on `DeviceNotRegistered`).
- Missed detection: if an occurrence has no acknowledgment N minutes (configurable) after its time → status `unanswered` → at most one "missed" follow-up to assignees.

## 11. Subscriptions & entitlements
- **Plans** defined in `packages/shared/plans.ts` and seeded into `plan_definitions` (single source; API reads DB at runtime so limits can change without app releases).
- **Purchases:** mobile via RevenueCat SDK (App Store / Play Billing). Web via RevenueCat Web Billing with Paddle or Stripe (D-006). RevenueCat `app_user_id` = PawPilot user UUID, so one person has one entitlement record across platforms.
- **Server truth:** RevenueCat webhook (Edge Function, verified with shared secret auth header) → updates `subscriptions` & `subscription_entitlements` → API checks entitlements on every gated action (`pp_plan_limit(household_id, key)`). Frontend state is never trusted.
- Household benefits: the household **owner's** plan defines household limits; members inherit features inside that household.
- Billing issues → grace period state; expiration → downgrade rules (read-only over-limit data, never delete).

## 12. Sharing (passport, handover, lost-pet, vet prep, emergency card)
- `share_links`: random 32-byte token (base64url) shown once; only **SHA-256 hash** stored; `expires_at` required (except Lost Pet pack may choose up to 90 days); `revoked_at`; `access_count`; optional passcode (hashed).
- Shared content is a **snapshot** (JSON of exactly what the owner selected at share time, plus listed document IDs) so later private edits don't leak. Owner can "refresh snapshot".
- Public viewer `/s/[token]` (server-rendered, `noindex`, no-store cache) resolves the hash with the service role, checks expiry/revocation, logs a `share_link_access` event (no IP stored beyond truncated /24 for abuse detection — decision in SECURITY_PLAN), and issues ≤ 5-minute signed URLs for included files.

## 13. Offline (mobile)
- Emergency cards, active sitter instructions and handover reports for pets the user can access are cached as JSON + compressed photo in app storage, **encrypted with a key stored in SecureStore**; refreshed on every app open while online; show "Last updated" timestamp; wiped on sign-out or when access is revoked/expired (checked at next online sync; sitter offline copy also carries its `expires_at` and hides itself after expiry even offline).
- TanStack Query persisted cache lets recently viewed screens open offline (read-only).

## 14. Search
- Postgres full-text (`tsvector` generated columns) across major tables + `document_chunks` with pgvector embeddings (`text-embedding-3-small` or successor, 1536 dims, configurable).
- `search_all(query, filters)` SQL function executed **as the user** so RLS filters results.
- Natural-language: an AI call converts the sentence into a validated filter object (`{pet_ids, types, date_from, date_to, keywords}`) then runs the normal search — the AI never queries the DB directly.

## 15. Performance & reliability
- Indexes on every foreign key + common filters (see DATABASE_DESIGN). Keyset pagination for long lists.
- Images: thumbnails generated at upload (sharp), served via signed URLs with client caching; Next.js `<Image>` for marketing assets.
- Upload progress (resumable TUS uploads for large files on mobile via Supabase Storage).
- Background processing, idempotent jobs (job keys), dead-letter queue table after max retries, Sentry alerts.
- Backups: Supabase Pro daily backups (7-day retention); weekly logical dump to separate storage bucket in another provider (Phase 11, low cost); point-in-time recovery add-on considered after revenue.
- Monitoring: Sentry error rates, function failures, queue depth, AI spend/day, notification send failures.

## 16. Key technical risks (summary; full list in `LAUNCH_RISKS_AND_COMPLIANCE.md`)
| Risk | Mitigation |
|---|---|
| AI extraction accuracy on messy vet docs | Human confirmation always; per-field confidence; test set; escalation model |
| AI costs vs $2.50 price | Quotas, cheap models first, caching, cost dashboard |
| RLS mistakes leaking data | pgTAP test for every table × role; deny-by-default; security review phase |
| Notification timing/DST bugs | Occurrence materialization with Luxon; DST unit tests |
| Web payments availability for owner's business country | Decision D-006 before Phase 8 |
| App Store review (health-adjacent claims, IAP rules) | Conservative copy, IAP for in-app purchases, demo account |
| Scope size (26 modules, 3 platforms) for one owner | Strict phases, checklist, shared packages |
| Financial-assistance data accuracy | Curated + verified directory with last-verified dates (D-010) |
