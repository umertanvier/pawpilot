# PawPilot — Feature Checklist & Traceability Matrix

> **Status:** updated after Phase 8 · **Date:** 2026-12-03 · Maintained every milestone.
> This file lists **every feature and sub-feature in the master command**, each with an ID, the build phase, where it is implemented (traceability), and its status.

**Status values:** `Not started` · `In progress` · `Implemented` · `Tested` · `Verified complete` · `Blocked`
A feature is **Verified complete** only when its UI, backend, database, permissions, validation, error handling and relevant tests all work.

**Trace column key:** `DB` = tables (DATABASE_DESIGN) · `API` = section in API_SPEC · `UI` = W (web) / M (mobile) / S (sitter view) / P (public page) · `T` = test suite (U unit, I integration/API, R RLS pgTAP, E web E2E, ME mobile E2E, AI AI-eval, MAN manual script)

---

## Summary

**After Phase 1 (2026-11-12):** 68 rows Tested · 86 Implemented (built; some wait on live Supabase or devices) · 20 In progress · 10 Blocked on owner decisions/accounts · 882 Not started (later phases) · 5 other (approval/report rows). Nothing is marked "Verified complete" yet: that needs a run against a real Supabase project and real phones.

**After Phase 2 (2026-11-12):** 34 more rows moved forward — M02 pet profiles (37 of 40 rows now Tested/Implemented; the rest are per-pet sections that belong to Phases 3–6), M03 dashboard pet overview and Add-pet quick action, M26-03 profile photo, PERF-05 image optimization, and the `pets`, `contacts` and `weight_measurements` tables. PERF-12 (Sentry) is now marked Blocked until you create a Sentry account. Still nothing "Verified complete": that needs real Supabase and real phones.

**After Phase 3 (2026-11-12):** Care Inbox (M04), Paperwork Assistant (M05), the document & AI pipeline (PIPE), pagination/filtering/sorting, file access, AI limits, and 9 more database tables moved to Tested or Implemented. Everything AI-related was tested against a stand-in for OpenAI; how accurately the real model reads real vet paperwork is **not measured yet** (needs your OpenAI key with a spending cap, plus a few anonymized sample documents).

**After Phase 4 (2026-11-14):** Health timeline (M06), Medications (M07), Vaccinations & preventive care (M08), Calendar (M11), Adherence history (M17), Notifications (M25) and notification settings (M26-12…16) moved to Tested or Implemented, with 10 more database tables. Push and email were tested against local stand-ins; **real phone delivery needs your Expo/EAS project (plus Apple Developer and Firebase), and real email needs a Resend key and a domain.** The phone screens were type-checked and bundled for iOS and Android but **not run on a phone or simulator here**.

**After Phase 5 (2026-11-16):** Family & caregiver management (M09), Sitter Mode (M10), the responsibility matrix (M16), handover reports with share links (M18), the audit trail for household events (M22), household settings (M26-07…11) and the matching plan gates (SUB-20/21) moved to Tested, with 7 more database tables (household_invitations, care_tasks, task_assignments, task_completions, sitter_instructions, care_handover_reports, share_links). Invitation email was tested against the local Resend stand-in. The phone screens were type-checked and bundled for iOS and Android but **not run on a phone or simulator here**.

**After Phase 6 (2026-11-30):** Pet Wallet (M12 — expenses, categories, totals, reports, insurance, claims, Claim Pack), the cost forecast (M19) and Vet Bill Rescue (M24 — bills explained, estimate vs invoice, comparisons, questions for the vet, Assistance Finder, applications, out-of-pocket) moved to Tested, with 13 more database tables plus 6 supporting ones (insurance_policy_documents, vet_question_lists, program_issue_reports, vet_cost_cases, cost_forecast_items, and the expense permission flags). D-010 resolved with option (a), a human-verified directory: **43 candidate listings are researched but hidden until someone verifies them** (see the Phase 6 report). AI bill explanations were tested against a stand-in; real-model wording needs your OpenAI key. The phone screens were type-checked and bundled for iOS and Android but **not run on a phone or simulator here**.

**After Phase 8 (2026-12-03):** subscriptions are built end to end in code — RevenueCat for the App Store, Google Play and the website (Paddle), webhooks with server-side checks, grace periods, read-only data after a downgrade, the Plan page on web and phone, and owner notifications. Selling needs your store and Paddle accounts (docs/BILLING_SETUP.md); real purchases were **not** tested.

**After Phase 7 (2026-12-01):** Vet Visit Prep (M13), the Pet Health Passport with share links (M14), the Emergency Pet Card with PDF, image and an offline copy on the phone (M15), life-stage checklists (M20), smart search (M21), the Lost Pet pack (M23), Download my data and shared-link management (M26-25/28), the public help center (M26-30) and the dashboard emergency shortcut (M03-17) moved to Tested, with 6 more database tables (vet_visit_preps, health_passports, emergency_cards, lost_pet_packs, life_stage_checklists, checklist_items). The phone screens were type-checked, bundled for iOS and Android, and opened in a phone-size browser from the app’s web build; **they were not run on a real phone or simulator**.

| Area | Checklist rows | Status |
|---|---|---|
| Phase 0 planning deliverables (P0) | 22 | Implemented — approved |
| Product identity, platforms, stack rules (G, PL, ST) | 100 | Not started (1 blocked on GitHub, 1 on D-006) |
| Feature modules M01–M26 | 784 | M01 mostly Tested (Phase 1) · M02 Tested/Implemented (Phase 2) · M03 partly · M04–M12, M16–M19, M22, M24, M25 Tested/Implemented through Phase 6 · others Not started |
| Subscriptions, data model, security, UX, pipeline, API, performance, accessibility (SUB, DB, SEC, UX, PIPE, API, PERF, A11Y) | 190 | Not started (design-only items marked Designed/Implemented; SUB-08 blocked on D-007) |
| Tests & phase gates (T, PH) | 20 rows (≈ 85 individual tests) | Not started |
| **Total** | **≈ 1,094 rows** (grouped rows like DB-01…49 and SEC-01…28 expand further) | **12 blocked on owner decisions** |

---

## P0 — Phase 0 planning deliverables (§29, §31)

| ID | Requirement | Status |
|---|---|---|
| P0-01 | Inspect existing project & repository | Implemented — workspace empty; no GitHub account linked; owner's computer not reachable (see report) |
| P0-02 | Identify what already exists | Implemented — nothing exists yet |
| P0-03 | Complete feature checklist (this file) | Implemented |
| P0-04 | Requirements-to-implementation traceability matrix (this file, Trace column) | Implemented |
| P0-05 | Propose system architecture | Implemented — ARCHITECTURE.md |
| P0-06 | Propose monorepo structure | Implemented — ARCHITECTURE.md §2 |
| P0-07 | Design database relationships | Implemented — DATABASE_DESIGN.md |
| P0-08 | Plan authentication & authorization | Implemented — ARCHITECTURE §4–5, SECURITY_PLAN |
| P0-09 | Plan storage & AI processing | Implemented — ARCHITECTURE §6–8 |
| P0-10 | Plan subscriptions | Implemented — ARCHITECTURE §11, PRODUCT_SPEC §5 |
| P0-11 | Plan deployment environments | Implemented — ARCHITECTURE §3 |
| P0-12 | Identify external services & required accounts | Implemented — SERVICES_AND_COSTS.md |
| P0-13 | Identify technical risks | Implemented — LAUNCH_RISKS_AND_COMPLIANCE.md |
| P0-14 | Break work into milestones | Implemented — IMPLEMENTATION_PLAN.md |
| P0-15 | PRODUCT_SPEC.md | Implemented |
| P0-16 | ARCHITECTURE.md | Implemented |
| P0-17 | DATABASE_DESIGN.md | Implemented |
| P0-18 | SECURITY_PLAN.md | Implemented |
| P0-19 | API_SPEC.md | Implemented |
| P0-20 | IMPLEMENTATION_PLAN.md | Implemented |
| P0-21 | DECISIONS.md | Implemented |
| P0-22 | Costs, external-integration list, legal/policy verification list | Implemented — SERVICES_AND_COSTS.md, LAUNCH_RISKS_AND_COMPLIANCE.md |

---

## G — Product identity & positioning (§2)

| ID | Requirement | Phase | Trace | Status |
|---|---|---|---|---|
| G-01 | Product name "PawPilot" used consistently | 1 | UI W/M/P, store listings | Not started |
| G-02 | Tagline "Your pet's entire care life, under control." | 1 | UI P landing | Not started |
| G-03 | Core promise "Upload your pet's paperwork once…" | 1 | UI P landing, onboarding | Not started |
| G-04 | Dog & cat owners scope | 2 | DB pets.species enum | Not started |
| G-05 | Organize: pet profiles, medical documents, vet records, vaccinations, medications, appointments, preventive care, family responsibilities, pet sitters, expenses, insurance, vet bills, financial assistance research, emergency info, AI document understanding, health & care history | 2–7 | see modules | Not started |
| G-06 | Features connected into workflows (upload→records→reminders→expenses; estimate→compare→fund; sitter→handover→emergency card) | 3–7 | PRODUCT_SPEC §2.1; T: E workflows | Not started |
| G-07 | Target customers served (dog/cat, multi-pet, senior pets, recurring meds, ongoing care, sitter users, families, insurance/document organizers, cost-struggling owners) | all | personas in PRODUCT_SPEC §2 | Not started |
| G-08 | Must not feel like a generic pet tracker | 1–7 | design system, workflows | Not started |
| G-09 | Positioning pillars 1–6 reflected in landing page & onboarding | 1, 11 | UI P | Not started |
| G-10 | Never claim a feature is unique unless verified (copy review) | 11 | MAN copy review checklist | Not started |
| G-11 | Compete on integration quality, reliability, usability, security, trust | all | — | Not started |

## PL — Platforms (§3)

| ID | Requirement | Phase | Trace | Status |
|---|---|---|---|---|
| PL-W01 | Website in Next.js | 1 | apps/web | Tested |
| PL-W02 | Responsive desktop | 1+ | T: E viewport matrix | Tested |
| PL-W03 | Responsive tablet | 1+ | T: E | Tested |
| PL-W04 | Responsive mobile browser | 1+ | T: E | Tested |
| PL-W05 | Professional landing page | 1, 11 | UI P | Tested |
| PL-W06 | Registration and login on web | 1 | API §2 | Implemented — needs live Supabase to test |
| PL-W07 | User dashboard on web | 2 | API §5 | Implemented |
| PL-W08 | All application modules available on web | 2–8 | — | Not started |
| PL-W09 | Account & subscription management on web | 1, 8 | API §2, §19 | In progress |
| PL-W10 | SEO-friendly public pages (SSR, metadata, sitemap, robots, structured data) | 1, 11 | UI P | Tested |
| PL-W11 | Privacy policy, terms, support, contact pages | 1 (stubs flagged as drafts), 11 (final) | UI P | Implemented (drafts, clearly marked) |
| PL-W12 | Accessible layouts | all | T: axe in E | Tested |
| PL-W13 | Loading, empty, success, error states on all screens | all | design system §9.5 | In progress |
| PL-W14 | Website is a fully functional product (not marketing only) | 2–8 | — | Not started |
| PL-I01 | iOS app with React Native + Expo | 1 | apps/mobile | Implemented (bundle compiles; not yet run on a device) |
| PL-I02 | Native-feeling navigation & interactions | 1, 9 | Expo Router native stack/tabs | Implemented |
| PL-I03 | Camera access (iOS) | 3, 9 | expo-camera / document scanner | Not started |
| PL-I04 | Photo library access (iOS) | 2, 9 | expo-image-picker | Not started |
| PL-I05 | Document & PDF uploads (iOS) | 3, 9 | expo-document-picker | Not started |
| PL-I06 | Push notifications (iOS) | 4, 9 | expo-notifications, APNs | Not started |
| PL-I07 | Secure authentication (iOS) | 1 | SecureStore | Implemented |
| PL-I08 | Deep links / universal links (iOS) | 5, 9 | associated domains | Not started |
| PL-I09 | Subscription integration (iOS) | 8 | RevenueCat | Implemented — RevenueCat SDK, Plan screen, buy/restore/manage; iOS bundle builds; needs App Store sandbox test (BILLING_SETUP §3, §8) |
| PL-I10 | Offline access to selected emergency info (iOS) | 7, 9 | encrypted cache | Implemented — the card is kept in the app’s private storage; check on a real iPhone in Phase 9 |
| PL-I11 | App lifecycle & permissions handling (iOS) | 9 | — | Not started |
| PL-I12 | App Store-ready structure (icons, splash, privacy manifest, usage strings) | 9, 11 | app.config | In progress |
| PL-A01 | Android app with React Native + Expo | 1 | apps/mobile | Implemented (bundle compiles; not yet run on a device) |
| PL-A02 | Android-compatible navigation & interface (back button, Material conventions) | 1, 9 | — | Implemented |
| PL-A03 | Camera & photo library (Android) | 3, 9 | — | Not started |
| PL-A04 | Document & PDF uploads (Android) | 3, 9 | — | Not started |
| PL-A05 | Push notifications (Android, FCM, channels) | 4, 9 | — | Not started |
| PL-A06 | Secure authentication (Android Keystore) | 1 | — | Implemented |
| PL-A07 | Deep links / App Links (Android) | 5, 9 | assetlinks.json | Not started |
| PL-A08 | Subscription integration (Android) | 8 | RevenueCat / Play Billing | Implemented — RevenueCat SDK with plan switch (replaces the old subscription); Android bundle builds; needs Play test (BILLING_SETUP §4, §8) |
| PL-A09 | Offline emergency info (Android) | 7, 9 | — | Implemented — the card is kept in the app’s private storage; check on a real Android phone in Phase 9 |
| PL-A10 | Google Play-ready structure (target SDK, data safety, icons) | 9, 11 | — | In progress |
| PL-S01 | One account across all three platforms | 1 | Supabase Auth | Implemented — needs live Supabase to test |
| PL-S02 | Same pets, documents, records, reminders, expenses, caregivers, settings everywhere | 2+ | single backend | Not started |
| PL-S03 | Changes sync across devices | 2+ | TanStack Query refetch + Realtime | Not started |
| PL-S04 | Secure session handling across platforms | 1 | ARCH §4 | Implemented |
| PL-S05 | Consistent business logic (shared packages) | 1+ | packages/shared | Tested |
| PL-S06 | Platform-specific UX where appropriate | all | — | Implemented |
| PL-S07 | No WebView wrapping of the website | 1 | — | Implemented |

## ST — Technology & architecture rules (§4)

| ID | Requirement | Phase | Status |
|---|---|---|---|
| ST-01 | Next.js website | 1 | Tested |
| ST-02 | React Native for iOS/Android | 1 | Implemented |
| ST-03 | Expo + Expo Router | 1 | Implemented |
| ST-04 | TypeScript (strict) | 1 | Tested |
| ST-05 | Reusable design system (tokens + web & native component libs) | 1 | Implemented |
| ST-06 | Shared validation schemas & types | 1 | Tested |
| ST-07 | Supabase | 1 | Implemented |
| ST-08 | PostgreSQL | 1 | Tested |
| ST-09 | Supabase Authentication | 1 | Implemented — needs live Supabase to test |
| ST-10 | Supabase Storage | 1 | Implemented |
| ST-11 | Row Level Security | 1 | Tested |
| ST-12 | Database migrations | 1 | Tested |
| ST-13 | Server-side functions/API routes for privileged ops | 1 | Tested |
| ST-14 | OpenAI API for extraction & assistant | 3 | Not started |
| ST-15 | All AI calls server-side | 3 | Not started |
| ST-16 | Structured outputs + schema validation | 3 | Not started |
| ST-17 | AI retry handling | 3 | Not started |
| ST-18 | AI confidence information | 3 | Not started |
| ST-19 | AI usage tracking | 3 | Not started |
| ST-20 | AI error handling | 3 | Not started |
| ST-21 | Expo Notifications for push | 4 | Implemented — server sends through Expo push (tested with a stand-in); phones register once your Expo/EAS project exists (Blocked: owner account) |
| ST-22 | In-app notification center | 4 | Tested (API + web E2E) |
| ST-23 | Email notifications where appropriate | 4 | Tested with a Resend stand-in — live sending needs your Resend key + domain |
| ST-24 | User-configurable notification preferences | 4 | Tested (API + web E2E) |
| ST-25 | RevenueCat for iOS/Android subscriptions | 8 | Implemented — RevenueCat in the app and on the server (D-091) |
| ST-26 | Separate web billing integration if supported for business jurisdiction | 8 | Implemented — Paddle through RevenueCat Web (D-006 answered); switched on by one setting (D-096) |
| ST-27 | Server-side subscription verification | 8 | Tested — webhook with shared password, re-read from RevenueCat with the secret key (D-092) |
| ST-28 | Entitlement sync across platforms | 8 | Tested — one RevenueCat customer per household across all stores; transfers handled |
| ST-29 | Git & GitHub | 1 | In progress — local git repo; GitHub not yet connected |
| ST-30 | Environment variables | 1 | Implemented |
| ST-31 | `.env.example` | 1 | Implemented |
| ST-32 | EAS Build for iOS/Android | 1, 9 | Implemented (eas.json); builds need Expo account |
| ST-33 | Automated tests | 1+ | Tested |
| ST-34 | CI/CD where practical (GitHub Actions) | 1 | Implemented (not yet run on GitHub) |
| ST-35 | Production and development environments | 1, 11 | In progress |
| ST-36 | Separation: UI components | 1 | Implemented |
| ST-37 | Separation: business logic (services) | 1 | Implemented |
| ST-38 | Separation: database operations (repositories) | 1 | Implemented |
| ST-39 | Separation: API routes | 1 | Implemented |
| ST-40 | Separation: authentication | 1 | Implemented |
| ST-41 | Separation: authorization | 1 | Tested |
| ST-42 | Separation: AI processing | 3 | Not started |
| ST-43 | Separation: file processing | 3 | Not started |
| ST-44 | Separation: notifications | 4 | Implemented (server/notify: engine, push, email — separate from features) |
| ST-45 | Separation: subscription verification | 8 | Tested — only the server writes plans; users can’t change subscriptions or read billing events (pgTAP) |
| ST-46 | Avoid unnecessary complexity without compromising security/maintainability | all | Implemented |

---

## M01 — Authentication & account management

| ID | Requirement | Phase | Trace | Status |
|---|---|---|---|---|
| M01-01 | Email registration | 1 | API §2 · UI W/M · T: I,E | Implemented — needs live Supabase to test |
| M01-02 | Email verification | 1 | Supabase Auth + Resend · T: I,E | Implemented — needs live Supabase to test |
| M01-03 | Login | 1 | T: I,E,ME | Implemented — needs live Supabase to test |
| M01-04 | Logout | 1 | T: E,ME | Implemented — needs live Supabase to test |
| M01-05 | Forgot password | 1 | API §2 · T: E | Implemented — needs live Supabase to test |
| M01-06 | Password reset | 1 | T: E | Implemented — needs live Supabase to test |
| M01-07 | Secure session management | 1 | ARCH §4 · T: I | Implemented |
| M01-08 | Session expiration and refresh | 1 | T: I (expired token), ME (resume) | Implemented — needs live Supabase to test |
| M01-09 | Optional Google sign-in | 1 | Supabase OAuth | Implemented — needs Google OAuth credentials |
| M01-10 | Optional Apple sign-in | 1 | expo-apple-authentication | Implemented — needs Apple Developer account |
| M01-11 | User profile | 1 | DB profiles · API GET /me | Tested |
| M01-12 | Profile editing | 1 | PATCH /me | Tested |
| M01-13 | Account security settings (password, sessions, sign out everywhere, MFA later) | 1, 10 | API §2 | In progress (password, email, sign-out-everywhere done; MFA in Phase 10) |
| M01-14 | Notification preferences | 4 | DB user_notification_preferences | Tested (API + web E2E) · mobile Implemented |
| M01-15 | Privacy preferences (AI consent, marketing, analytics) | 1 | profiles.privacy_prefs | Tested |
| M01-16 | Subscription information in account | 8 | API §19 | Tested — Settings → Plan (web and phone) |
| M01-17 | Data export | 7 | POST /me/export · T: I | Tested — see M26-25 |
| M01-18 | Account deletion (in-app, both stores) | 1 (flow), 10 (purge tests) | DATABASE_DESIGN §6 · T: I,R | In progress (request/cancel/deactivate tested; purge function tested; daily purge job not built) |
| M01-19 | Re-authentication for sensitive actions | 1 | POST /auth/reauth · T: I | Tested (enforcement); re-auth check itself needs live Supabase |
| M01-20 | Appropriate (generic, plain-English) error messages | 1 | error catalog | Tested |
| M01-21 | Rate limiting on auth-sensitive endpoints | 1 | SECURITY §2 · T: I | Tested |
| M01-22 | Protection against unauthorized account access | 1 | leaked-password check, verification, limits | Tested |
| M01-23 | Simple guided onboarding | 2 | UI W/M | Implemented |
| M01-24 | Onboarding step: create account | 1 | | Tested |
| M01-25 | Onboarding step: add first pet | 2 | | Not started |
| M01-26 | Onboarding step: upload existing pet records | 3 | | Not started |
| M01-27 | Onboarding step: configure basic reminders | 4 | | Implemented — web/mobile step links to the calendar and completes itself when the first reminder is made |
| M01-28 | Onboarding step: invite household members | 5 | UI W+M · T I,E | Implemented — the welcome screen (web and phone) shows pending invitations first; inviting lives in Family & Caregivers |
| M01-29 | Onboarding step: explain how PawPilot works | 2 | | Tested |
| M01-30 | Skip nonessential steps & complete later (persistent onboarding card) | 2 | profiles.onboarding_state | Tested |

## M02 — Multiple pet profiles

| ID | Requirement | Phase | Trace | Status |
|---|---|---|---|---|
| M02-01 | Create & manage multiple pets | 2 | DB pets · API §4 · T: I,E | Tested (web E2E + API tests; mobile screen built) |
| M02-02 | Pet name | 2 | | Tested (web E2E + API tests; mobile screen built) |
| M02-03 | Profile photo | 2 | pet-photos bucket | Tested (re-encoded, EXIF/GPS stripped, private; camera + library on mobile) |
| M02-04 | Species | 2 | enum | Tested (web E2E + API tests; mobile screen built) |
| M02-05 | Dog/cat selection | 2 | | Tested (web E2E + API tests; mobile screen built) |
| M02-06 | Breed | 2 | searchable list + free text | Tested (dog/cat suggestion list + free text) |
| M02-07 | Date of birth | 2 | | Tested (web E2E + API tests; mobile screen built) |
| M02-08 | Estimated age if DOB unknown | 2 | age_is_estimated | Tested (unit tests for estimated age) |
| M02-09 | Sex | 2 | | Tested (web E2E + API tests; mobile screen built) |
| M02-10 | Weight | 2 | weight_measurements | Tested (initial weight + weight history with trend) |
| M02-11 | Color | 2 | | Tested (web E2E + API tests; mobile screen built) |
| M02-12 | Microchip number (optional) | 2 | | Implemented (web + mobile; covered by API tests) |
| M02-13 | Adoption date | 2 | | Implemented (web + mobile; covered by API tests) |
| M02-14 | Spayed/neutered status | 2 | | Implemented (web + mobile; covered by API tests) |
| M02-15 | Allergies | 2 | | Tested (web E2E + API tests; mobile screen built) |
| M02-16 | Sensitivities | 2 | | Implemented (web + mobile; covered by API tests) |
| M02-17 | Owner-entered medical conditions | 2 | | Implemented (web + mobile; covered by API tests) |
| M02-18 | Special care notes | 2 | | Implemented (web + mobile; covered by API tests) |
| M02-19 | Primary veterinary clinic | 2 | contacts | Tested (web E2E + API tests; mobile screen built) |
| M02-20 | Emergency veterinary clinic | 2 | contacts | Implemented (web + mobile; covered by API tests) |
| M02-21 | Veterinary contact details | 2 | contacts | Tested (household contacts, add inline from pet form; tap-to-call on mobile) |
| M02-22 | Insurance provider | 2 | | Implemented (only shown to people allowed to see insurance) |
| M02-23 | Insurance policy details (optional) | 2, 6 | insurance_policies | In progress — provider saved now; policy details arrive with Pet Wallet (Phase 6) |
| M02-24 | Custom notes | 2 | | Implemented (web + mobile; covered by API tests) |
| M02-25 | Per-pet dashboard | 2 | GET /pets/:id/dashboard | Implemented — the pet profile page/screen is the per-pet hub (GET /pets/:id); its sections fill in as Phases 3–6 ship |
| M02-26 | Per-pet medical history | 4 | | Tested (API + web E2E) · mobile Implemented |
| M02-27 | Per-pet document collection | 3 | | Implemented (web + mobile) (documents card on the pet profile) |
| M02-28 | Per-pet medication list | 4 | | Tested (API + web E2E) · mobile Implemented |
| M02-29 | Per-pet vaccination history | 4 | | Tested (API + web E2E) · mobile Implemented |
| M02-30 | Per-pet preventive-care schedule | 4 | | Tested (API + web E2E) · mobile Implemented |
| M02-31 | Per-pet appointments | 4 | | Tested (API + web E2E) · mobile Implemented |
| M02-32 | Per-pet expenses | 6 | | Not started |
| M02-33 | Per-pet care reminders | 4 | | Tested (API + web E2E) · mobile Implemented |
| M02-34 | Per-pet caregivers & permissions | 5 | DB pet_permissions · API §13 · UI W+M · T I,R,E | Tested (per-pet permission editor, web + phone; T-HH-06) |
| M02-35 | Per-pet health timeline | 4 | | Tested (API + web E2E) · mobile Implemented |
| M02-36 | Add pet | 2 | | Tested (web E2E + API tests; mobile screen built) |
| M02-37 | Edit pet | 2 | | Tested (partial edits never wipe other fields) |
| M02-38 | Archive pet | 2 | | Tested (archive + restore; plan limit respected on restore) |
| M02-39 | Delete pet | 2 | | Tested (owner only; must type the pet’s name; photo files removed) |
| M02-40 | No cross-household pet exposure | 2 | T: R, I (IDOR) | Tested (DB, API and E2E: another household gets 404 for page, data and photo) |

## M03 — Main dashboard

| ID | Requirement | Phase | Status |
|---|---|---|---|
| M03-01 | Polished overview dashboard | 2 | In progress |
| M03-02 | Welcome section | 2 | Implemented |
| M03-03 | Pet selector | 2 | Implemented (pet cards on dashboard and My Pets open each pet; household switcher with Phase 5) |
| M03-04 | Multi-pet overview | 2 | Tested (dashboard shows every active pet with breed, age, weight, vet) |
| M03-05 | Today's care tasks | 5 | Tested — care tasks appear in Today (kind “task”) and in Family › Care tasks |
| M03-06 | Upcoming appointments | 4 | Tested — dashboard “Today” card (web E2E) · mobile Home Today |
| M03-07 | Medication reminders | 4 | Tested — doses in “Today” with Given/Skip (web E2E) · mobile Home |
| M03-08 | Upcoming vaccinations | 4 | Implemented — vaccination due dates appear in Today and the calendar |
| M03-09 | Preventive-care reminders | 4 | Implemented — preventive care due appears in Today and the calendar |
| M03-10 | Missed or overdue tasks | 4–5 | In progress — overdue care and “Not logged” doses show in Today/calendar; caregiver task misses come with Phase 5 |
| M03-11 | Recent uploaded documents | 3 | Tested (API + end-to-end, AI stand-in) |
| M03-12 | Recent veterinary visits | 4 | In progress — attended vet appointments appear on each pet’s health timeline; no separate dashboard card yet |
| M03-13 | Family/caregiver activity | 5 | Tested — Family › Activity feed (web + phone), filtered by what you may see |
| M03-14 | Assigned tasks | 5 | Tested — “Only mine” filter on care tasks; assignee reminders |
| M03-15 | Monthly pet expenses | 6 | Tested — dashboard “Pet Wallet” card: spent this month and last 12 months (web E2E) · mobile Home card |
| M03-16 | Important alerts | 3–8 | In progress — documents to review, details ready to add, notification bell; more alerts in Phases 5–8 |
| M03-17 | Emergency information shortcut | 7 | Tested — “In an emergency” on the dashboard (web and phone): each pet’s card and a call button for the emergency vet |
| M03-18 | Quick actions container | 2 | Implemented (shows only actions that work today) |
| M03-19 | Quick action: Add pet | 2 | Tested |
| M03-20 | Quick action: Upload document | 3 | Tested (API + end-to-end, AI stand-in) |
| M03-21 | Quick action: Add medication | 4 | Implemented — “Add medication” quick action (web) · mobile via pet Health |
| M03-22 | Quick action: Add appointment | 4 | Tested — “Add appointment or reminder” quick action → calendar (web E2E) · mobile Calendar + |
| M03-23 | Quick action: Add expense | 6 | Tested — “Add expense” quick action (web E2E) |
| M03-24 | Quick action: Create reminder | 4 | Tested — same quick action (web E2E) · mobile Calendar + |
| M03-25 | Quick action: Invite caregiver | 5 | Implemented — dashboard quick action “Family & caregivers” → invite |
| M03-26 | Quick action: Open Pet Wallet | 6 | Tested — dashboard card and navigation · mobile Home + Settings |
| M03-27 | Quick action: Open Vet Bill Rescue | 6 | Tested — dashboard card and navigation · mobile Home + Settings |
| M03-28 | Adapts to user's actual data | 2+ | Implemented |
| M03-29 | No meaningless empty charts or fake info | 2+ | Implemented |

## M04 — AI Pet Care Inbox

| ID | Requirement | Phase | Trace | Status |
|---|---|---|---|---|
| M04-01 | Centralized inbox for all pet paperwork | 3 | API §6 · UI W/M | Tested (API + end-to-end, AI stand-in) |
| M04-02 | Supports vet invoices | 3 | doc type schema | Implemented — schema + checks built; accuracy with the real AI model still to be measured |
| M04-03 | Supports vet estimates | 3 | | Implemented — schema + checks built; accuracy with the real AI model still to be measured |
| M04-04 | Supports vaccination certificates | 3 | | Tested (vaccination certificate end to end, AI stand-in); live accuracy to be measured |
| M04-05 | Supports prescriptions | 3 | | Implemented — schema + checks built; accuracy with the real AI model still to be measured |
| M04-06 | Supports discharge summaries | 3 | | Implemented — schema + checks built; accuracy with the real AI model still to be measured |
| M04-07 | Supports laboratory reports | 3 | | Implemented — schema + checks built; accuracy with the real AI model still to be measured |
| M04-08 | Supports blood test reports | 3 | | Implemented — schema + checks built; accuracy with the real AI model still to be measured |
| M04-09 | Supports imaging-related documents | 3 | | Implemented — schema + checks built; accuracy with the real AI model still to be measured |
| M04-10 | Supports treatment plans | 3 | | Implemented — schema + checks built; accuracy with the real AI model still to be measured |
| M04-11 | Supports medication instructions | 3 | | Implemented — schema + checks built; accuracy with the real AI model still to be measured |
| M04-12 | Supports preventive-care records | 3 | | Implemented — schema + checks built; accuracy with the real AI model still to be measured |
| M04-13 | Supports pet insurance documents | 3 | | Implemented — schema + checks built; accuracy with the real AI model still to be measured |
| M04-14 | Supports insurance claim documents | 3 | | Implemented — schema + checks built; accuracy with the real AI model still to be measured |
| M04-15 | Supports vet visit summaries | 3 | | Implemented — schema + checks built; accuracy with the real AI model still to be measured |
| M04-16 | Supports other pet-related PDFs and images | 3 | | Implemented — schema + checks built; accuracy with the real AI model still to be measured |
| M04-17 | Upload PDF | 3 | T: I,E | Tested (API + end-to-end, AI stand-in) |
| M04-18 | Upload JPG | 3 | | Tested (API tests, AI stand-in) |
| M04-19 | Upload JPEG | 3 | | Tested (API tests, AI stand-in) |
| M04-20 | Upload PNG | 3 | | Implemented (web + mobile) (same checks as JPG) |
| M04-21 | Validate file size | 3 | T: I | Tested (API tests, AI stand-in) |
| M04-22 | Validate file type (magic bytes) | 3 | T: I | Tested (API tests, AI stand-in) |
| M04-23 | Handle upload errors (retry, clear messages) | 3 | | Tested (API tests, AI stand-in) — resumable pieces, retries, plain-English errors |
| M04-24 | Extract document type | 3 | AI · T: AI | Tested (API tests, AI stand-in); live accuracy to be measured |
| M04-25 | Extract associated pet | 3 | | Tested (API tests, AI stand-in); live accuracy to be measured |
| M04-26 | Extract veterinary clinic | 3 | | Tested (API tests, AI stand-in); live accuracy to be measured |
| M04-27 | Extract provider name | 3 | | Implemented — schema + checks built; accuracy with the real AI model still to be measured |
| M04-28 | Extract document date | 3 | | Tested (API tests, AI stand-in); live accuracy to be measured |
| M04-29 | Extract visit date | 3 | | Implemented — schema + checks built; accuracy with the real AI model still to be measured |
| M04-30 | Extract medication names | 3 | | Implemented — schema + checks built; accuracy with the real AI model still to be measured |
| M04-31 | Extract dosage exactly as written | 3 | verbatim check | Tested (API tests, AI stand-in); live accuracy to be measured |
| M04-32 | Extract frequency exactly as written | 3 | | Tested (API tests, AI stand-in); live accuracy to be measured |
| M04-33 | Extract start/end dates when stated | 3 | | Implemented — schema + checks built; accuracy with the real AI model still to be measured |
| M04-34 | Extract vaccine name | 3 | | Tested (API tests, AI stand-in); live accuracy to be measured |
| M04-35 | Extract vaccination date | 3 | | Tested (API tests, AI stand-in); live accuracy to be measured |
| M04-36 | Extract explicitly stated next due date (never inferred) | 3 | | Tested (API tests, AI stand-in); live accuracy to be measured |
| M04-37 | Extract treatment information | 3 | | Implemented — schema + checks built; accuracy with the real AI model still to be measured |
| M04-38 | Extract invoice items | 3 | | Tested (API tests, AI stand-in); live accuracy to be measured |
| M04-39 | Extract itemized costs | 3 | | Tested (API tests, AI stand-in); live accuracy to be measured |
| M04-40 | Extract taxes | 3 | | Implemented — schema + checks built; accuracy with the real AI model still to be measured |
| M04-41 | Extract fees | 3 | | Implemented — schema + checks built; accuracy with the real AI model still to be measured |
| M04-42 | Extract total amount | 3 | | Tested (API tests, AI stand-in); live accuracy to be measured |
| M04-43 | Extract insurance information | 3 | | Implemented — schema + checks built; accuracy with the real AI model still to be measured |
| M04-44 | Extract explicit follow-up instructions | 3 | | Implemented — schema + checks built; accuracy with the real AI model still to be measured |
| M04-45 | Review: show original document | 3 | DocumentViewer | Tested (API + end-to-end, AI stand-in) |
| M04-46 | Review: show extracted fields | 3 | | Tested (API + end-to-end, AI stand-in) |
| M04-47 | Review: show confidence/uncertainty | 3 | | Tested (API + end-to-end, AI stand-in) |
| M04-48 | Review: highlight info needing review | 3 | | Tested (API + end-to-end, AI stand-in) |
| M04-49 | Review: owner corrects extracted info | 3 | | Tested (API + end-to-end, AI stand-in) |
| M04-50 | Review: owner confirms or rejects fields | 3 | | Tested (API + end-to-end, AI stand-in) |
| M04-51 | Only confirmed info creates verified records/reminders | 3 | confirm_extraction RPC · T: I | Tested (API + end-to-end, AI stand-in) |
| M04-52 | Preserve source document link | 3 | source_document_id | Tested (API tests, AI stand-in) (weights keep their source document) |
| M04-53 | Record confirmation and subsequent edits | 3 | extraction_review_events | Tested (API + end-to-end, AI stand-in) |
| M04-54 | Never silently convert uncertain AI extraction into confirmed info | 3 | T: I | Tested (API + end-to-end, AI stand-in) |
| M04-55 | Document search | 3 | | Tested (API tests, AI stand-in) + web/mobile screens |
| M04-56 | Filters | 3 | | Tested (API tests, AI stand-in) + web/mobile screens |
| M04-57 | Pet filter | 3 | | Implemented (web + mobile) (one-pet households in tests) |
| M04-58 | Document-type filter | 3 | | Tested (API tests, AI stand-in) + web/mobile screens |
| M04-59 | Date filter | 3 | | Tested (API tests, AI stand-in) + web/mobile screens |
| M04-60 | Sorting | 3 | | Tested (API tests, AI stand-in) + web/mobile screens |
| M04-61 | Preview | 3 | | Tested (API tests, AI stand-in) + web/mobile screens |
| M04-62 | Download | 3 | | Tested (API tests, AI stand-in) + web/mobile screens |
| M04-63 | Rename | 3 | | Tested (API tests, AI stand-in) + web/mobile screens |
| M04-64 | Categorize | 3 | | Tested (API tests, AI stand-in) + web/mobile screens |
| M04-65 | Archive | 3 | | Tested (API tests, AI stand-in) + web/mobile screens |
| M04-66 | Delete | 3 | | Tested (API tests, AI stand-in) + web/mobile screens |
| M04-67 | Upload history | 3 | | Tested (API tests, AI stand-in) + web/mobile screens |
| M04-68 | Duplicate warnings | 3 | | Tested (API + end-to-end, AI stand-in) |
| M04-69 | Duplicate detection via file fingerprints & metadata | 3 | sha256, phash, text hash · T: I | Tested (API + end-to-end, AI stand-in) |
| M04-70 | Duplicate: show warning | 3 | | Tested (API + end-to-end, AI stand-in) |
| M04-71 | Duplicate: identify potential match | 3 | | Tested (API + end-to-end, AI stand-in) |
| M04-72 | Duplicate: let user compare | 3 | | Tested (API + end-to-end, AI stand-in) |
| M04-73 | Duplicate: keep both or remove one | 3 | | Tested (API + end-to-end, AI stand-in) |
| M04-74 | Never auto-delete documents | 3 | T: I | Tested — documents are only removed when the person chooses |

## M05 — AI Pet Paperwork Assistant

| ID | Requirement | Phase | Status |
|---|---|---|---|
| M05-01 | Assistant answers from user's authorized docs & records | 3 | Tested (API + end-to-end, AI stand-in) |
| M05-02 | Example: explain invoice in simple English | 3 | Implemented — answer quality with the real AI model still to be measured |
| M05-03 | Example: summarize last vet visit | 3 | Implemented — answer quality with the real AI model still to be measured |
| M05-04 | Example: medication listed in prescription | 3 | Implemented — answer quality with the real AI model still to be measured |
| M05-05 | Example: follow-up instructions in discharge summary | 3 | Implemented — answer quality with the real AI model still to be measured |
| M05-06 | Example: vaccination history | 3 (+4 structured records) | Implemented — answer quality with the real AI model still to be measured |
| M05-07 | Example: compare two records | 3 | Implemented — answer quality with the real AI model still to be measured |
| M05-08 | Example: questions for my vet | 3 | Implemented — answer quality with the real AI model still to be measured |
| M05-09 | Example: last recorded weight | 3 (+4) | Implemented — answer quality with the real AI model still to be measured |
| M05-10 | Example: summarize documents uploaded this month | 3 | Implemented — answer quality with the real AI model still to be measured |
| M05-11 | Example: find documents mentioning a medication | 3 | Implemented — answer quality with the real AI model still to be measured |
| M05-12 | Plain-English answers | 3 | Implemented — answer quality with the real AI model still to be measured |
| M05-13 | In-app document citations/links | 3 | Tested (API + end-to-end, AI stand-in) |
| M05-14 | Pet-specific context | 3 | Implemented — answer quality with the real AI model still to be measured |
| M05-15 | Respects household permissions | 3 | Tested (search runs with the person’s own permissions; DB + API tests) |
| M05-16 | Searches only authorized documents | 3 | Tested (DB + API tests) |
| M05-17 | Explains uncertainty | 3 | Implemented — answer quality with the real AI model still to be measured |
| M05-18 | Distinguishes extracted facts vs owner-entered info | 3 | Implemented — answer quality with the real AI model still to be measured |
| M05-19 | Does not invent missing information | 3 | Implemented — answer quality with the real AI model still to be measured |
| M05-20 | Doesn't claim to have read a failed document | 3 | Tested (API tests, AI stand-in) (unread/failed documents are labeled for the AI) |
| M05-21 | Doesn't expose another member's restricted data | 3 | Tested — chats are private even from the household owner |
| M05-22 | Must not diagnose diseases | 3 | Implemented — answer quality with the real AI model still to be measured |
| M05-23 | Must not prescribe medication | 3 | Implemented — answer quality with the real AI model still to be measured |
| M05-24 | Must not recommend changing dosage | 3 | Tested (API tests, AI stand-in) (dosing questions get a vet note) |
| M05-25 | Must not override a veterinarian | 3 | Implemented — answer quality with the real AI model still to be measured |
| M05-26 | Must not declare a treatment unnecessary | 3 | Implemented — answer quality with the real AI model still to be measured |
| M05-27 | Must not make unsupported medical claims | 3 | Implemented — answer quality with the real AI model still to be measured |
| M05-28 | Emergencies → contact vet/emergency hospital immediately | 3 | Tested (API + end-to-end, AI stand-in) (emergency guidance shown first) |

## M06 — Health records & timeline

| ID | Requirement | Phase | Status |
|---|---|---|---|
| M06-01 | Chronological health timeline per pet | 4 | Tested (API + web E2E) · mobile Implemented |
| M06-02 | Record: veterinary visits | 4 | Tested (API + web E2E) · mobile Implemented |
| M06-03 | Record: vaccinations | 4 | Tested (API + web E2E) · mobile Implemented |
| M06-04 | Record: medications | 4 | Tested (API + web E2E) · mobile Implemented |
| M06-05 | Record: treatments | 4 | Tested (API + web E2E) · mobile Implemented |
| M06-06 | Record: procedures | 4 | Tested (API + web E2E) · mobile Implemented |
| M06-07 | Record: surgeries | 4 | Tested (API + web E2E) · mobile Implemented |
| M06-08 | Record: lab reports | 4 | Tested (API + web E2E) · mobile Implemented |
| M06-09 | Record: weight measurements | 4 | Tested (weights from Phase 2 appear on the timeline) |
| M06-10 | Record: allergies | 4 | Tested (API + web E2E) · mobile Implemented |
| M06-11 | Record: owner observations | 4 | Tested (API + web E2E) · mobile Implemented |
| M06-12 | Record: follow-up instructions | 4 | Tested (API + web E2E) · mobile Implemented |
| M06-13 | Record: other health events | 4 | Tested (API + web E2E) · mobile Implemented |
| M06-14 | Field: pet association | 4 | Tested (API + web E2E) · mobile Implemented |
| M06-15 | Field: record type | 4 | Tested (API + web E2E) · mobile Implemented |
| M06-16 | Field: date | 4 | Tested (API + web E2E) · mobile Implemented |
| M06-17 | Field: description | 4 | Tested (API + web E2E) · mobile Implemented |
| M06-18 | Field: notes | 4 | Tested (API + web E2E) · mobile Implemented |
| M06-19 | Field: related document | 4 | Tested (web: pick a related document; confirmed details link back) · mobile shows records, linking a document is web-only for now |
| M06-20 | Field: vet provider if applicable | 4 | Implemented (web picker + API) · mobile web-only for now |
| M06-21 | Field: created by | 4 | Implemented (shown in the record view) |
| M06-22 | Field: last updated | 4 | Implemented (shown in the record view) |
| M06-23 | Edit history where appropriate | 4 | Tested (database trigger keeps every change; history view on web and mobile) |
| M06-24 | Timeline search | 4 | Tested (API + web E2E) · mobile Implemented |
| M06-25 | Timeline filters | 4 | Tested (API + web E2E) · mobile Implemented |
| M06-26 | Record editing | 4 | Tested (API + web E2E) · mobile Implemented |
| M06-27 | Record deletion | 4 | Tested (API + web E2E) · mobile Implemented |
| M06-28 | Document links | 4 | Tested (API + web E2E) · mobile Implemented |
| M06-29 | Export (PDF/CSV) | 4/7 | Tested — PDF + CSV export of the (filtered) timeline (web; mobile share sheet). Full Health Passport is Phase 7 |
| M06-30 | Distinguish confirmed / owner-entered / AI-extracted | 4 | Tested — every item labeled “Entered by your household” / “From a document you confirmed” |

## M07 — Medication management

| ID | Requirement | Phase | Status |
|---|---|---|---|
| M07-01 | Field: pet | 4 | Tested (API + web E2E) · mobile Implemented |
| M07-02 | Field: medication name | 4 | Tested (API + web E2E) · mobile Implemented |
| M07-03 | Field: dosage as prescribed/entered | 4 | Tested (API + web E2E) · mobile Implemented |
| M07-04 | Field: frequency | 4 | Tested (API + web E2E) · mobile Implemented |
| M07-05 | Field: start date | 4 | Tested (API + web E2E) · mobile Implemented |
| M07-06 | Field: end date | 4 | Tested (API + web E2E) · mobile Implemented |
| M07-07 | Field: instructions | 4 | Tested (API + web E2E) · mobile Implemented |
| M07-08 | Field: prescribing veterinarian | 4 | Tested (API + web E2E) · mobile Implemented |
| M07-09 | Field: notes | 4 | Tested (API + web E2E) · mobile Implemented |
| M07-10 | Field: prescription attachment | 4 | Implemented (web: pick the prescription document; API) · mobile web-only for now |
| M07-11 | Field: refill information | 4 | Tested (API + web E2E) · mobile Implemented |
| M07-12 | Medication schedule | 4 | Tested (API + web E2E) · mobile Implemented |
| M07-13 | Daily reminders | 4 | Tested (API + web E2E) · mobile Implemented |
| M07-14 | Multiple daily reminders | 4 | Tested (API + web E2E) · mobile Implemented |
| M07-15 | Start/end date handling | 4 | Tested (API + web E2E) · mobile Implemented |
| M07-16 | Upcoming medication view | 4 | Tested (API + web E2E) · mobile Implemented |
| M07-17 | Completed medication log | 4 | Tested (API + web E2E) · mobile Implemented |
| M07-18 | Skipped medication log | 4 | Tested (API + web E2E) · mobile Implemented |
| M07-19 | Missed reminder status | 4 | Tested (API + web E2E) · mobile Implemented |
| M07-20 | Refill reminders | 4 | Tested (API + web E2E) · mobile Implemented |
| M07-21 | Medication history | 4 | Tested (API + web E2E) · mobile Implemented |
| M07-22 | Calendar view | 4 | Tested (doses on the shared calendar) |
| M07-23 | Caregiver assignment | 5 | Implemented — medications show in the responsibility matrix for everyone who may log them; “medication” care tasks can be assigned |
| M07-24 | Notification settings per medication | 4 | Tested — reminders on/off and “remind me before” per medication |
| M07-25 | Edit medication records | 4 | Tested (API + web E2E) · mobile Implemented |
| M07-26 | Discontinue medication records | 4 | Tested (API + web E2E) · mobile Implemented |
| M07-27 | Missed reminder ≠ proof medication not given (UI wording) | 4 | Tested — “Not logged” wording; follow-up says “Nobody has logged this dose yet” (T-MED-04) |
| M07-28 | Reminder status tracked separately from administration | 4 | Tested — reminder status and dose log stored and shown separately (T-MED-04) |
| M07-29 | Never calculate/modify/recommend dosage | 4 | Tested — dose and frequency stored verbatim, never computed (T-MED-01) |

## M08 — Vaccination & preventive care

| ID | Requirement | Phase | Status |
|---|---|---|---|
| M08-01 | Vaccination tracking | 4 | Tested (API + web E2E) · mobile Implemented |
| M08-02 | Field: pet | 4 | Tested (API + web E2E) · mobile Implemented |
| M08-03 | Field: vaccine name | 4 | Tested (API + web E2E) · mobile Implemented |
| M08-04 | Field: date administered | 4 | Tested (API + web E2E) · mobile Implemented |
| M08-05 | Field: confirmed next due date | 4 | Tested (API + web E2E) · mobile Implemented |
| M08-06 | Field: veterinary clinic | 4 | Tested (API + web E2E) · mobile Implemented |
| M08-07 | Field: related document | 4 | Tested (API + web E2E) · mobile Implemented |
| M08-08 | Field: notes | 4 | Tested (API + web E2E) · mobile Implemented |
| M08-09 | Preventive: flea prevention | 4 | Tested (API + web E2E) · mobile Implemented |
| M08-10 | Preventive: tick prevention | 4 | Tested (API + web E2E) · mobile Implemented |
| M08-11 | Preventive: heartworm prevention | 4 | Tested (API + web E2E) · mobile Implemented |
| M08-12 | Preventive: grooming | 4 | Tested (API + web E2E) · mobile Implemented |
| M08-13 | Preventive: dental care | 4 | Tested (API + web E2E) · mobile Implemented |
| M08-14 | Preventive: routine vet checkups | 4 | Tested (API + web E2E) · mobile Implemented |
| M08-15 | Preventive: custom owner reminders | 4 | Tested (API + web E2E) · mobile Implemented |
| M08-16 | Recurring reminders | 4 | Tested (API + web E2E) · mobile Implemented |
| M08-17 | Upcoming reminders | 4 | Tested (API + web E2E) · mobile Implemented |
| M08-18 | Overdue reminders | 4 | Tested (API + web E2E) · mobile Implemented |
| M08-19 | Completed status | 4 | Tested (API + web E2E) · mobile Implemented |
| M08-20 | History | 4 | Tested (API + web E2E) · mobile Implemented |
| M08-21 | Attachments | 4 | Implemented (web: link a certificate/attachment; API) · mobile web-only for now |
| M08-22 | Calendar integration | 4 | Tested (due dates on the calendar and the private calendar link) |
| M08-23 | Never invent vaccination schedules/due dates | 4 | Tested — no due date unless entered or confirmed (database rule + test) |
| M08-24 | Only owner-entered or explicitly confirmed dates | 4 | Tested — provenance required on every next due date (pgTAP + API test) |

## M09 — Family & caregiver management

| ID | Requirement | Phase | Status |
|---|---|---|---|
| M09-01 | Household creation | 1–2 | Tested |
| M09-02 | Member invitations | 5 | Tested (API integration + web E2E) |
| M09-03 | Invitation acceptance | 5 | Tested (API integration + web E2E) |
| M09-04 | Invitation expiration | 5 | Tested (API integration + web E2E) |
| M09-05 | Invitation revocation | 5 | Tested (API integration + web E2E) |
| M09-06 | Role-based permissions | 5 | Tested (API integration + web E2E) |
| M09-07 | Pet-specific access | 5 | Tested (API integration + web E2E) |
| M09-08 | Member removal | 5 | Tested (API integration + web E2E) |
| M09-09 | Caregiver activity | 5 | Tested (API integration + web E2E) |
| M09-10 | Role: Owner | 1 | Tested |
| M09-11 | Role: Family member | 5 | Tested (API integration + web E2E) |
| M09-12 | Role: Caregiver | 5 | Tested (API integration + web E2E) |
| M09-13 | Role: Pet sitter | 5 | Tested (API integration + web E2E) |
| M09-14 | Control: which pets a person can access | 5 | Tested (API integration + web E2E) |
| M09-15 | Control: which information they can view | 5 | Tested (API integration + web E2E) |
| M09-16 | Control: whether they can edit records | 5 | Tested (API integration + web E2E) |
| M09-17 | Control: whether they can complete tasks | 5 | Tested (API integration + web E2E) |
| M09-18 | Control: whether they can view expenses | 5 | Implemented (flag stored and editable; expenses arrive in Phase 6) |
| M09-19 | Control: whether they can manage documents | 5 | Tested (API integration + web E2E) |
| M09-20 | Control: whether they can invite others | 5 | Implemented (flag `invite`; the API honours it for family members) |
| M09-21 | Assign feeding tasks | 5 | Tested (API integration + web E2E) |
| M09-22 | Assign medication tasks | 5 | Tested (API integration + web E2E) |
| M09-23 | Assign grooming tasks | 5 | Tested (API integration + web E2E) |
| M09-24 | Assign appointments | 5 | Tested (API integration + web E2E) |
| M09-25 | Assign custom care tasks | 5 | Tested (API integration + web E2E) |
| M09-26 | Set due dates | 5 | Tested (API integration + web E2E) |
| M09-27 | Create recurring tasks | 5 | Tested (API integration + web E2E) |
| M09-28 | Add instructions | 5 | Tested (API integration + web E2E) |
| M09-29 | Track completion | 5 | Tested (API integration + web E2E) |
| M09-30 | Add notes | 5 | Tested (API integration + web E2E) |
| M09-31 | Attach photo proof where appropriate | 5 | Tested (API integration + web E2E) |
| M09-32 | Receive notifications for tasks | 5 | Tested (API integration + web E2E) |
| M09-33 | Least-privilege access by default | 5 | Tested (API integration + web E2E) |

## M10 — Temporary Pet Sitter Mode

| ID | Requirement | Phase | Status |
|---|---|---|---|
| M10-01 | Dedicated Pet Sitter Mode | 5 | Tested (API integration + web E2E) |
| M10-02 | Select one or more pets | 5 | Tested (API integration + web E2E) |
| M10-03 | Set access start date | 5 | Tested (API integration + web E2E) |
| M10-04 | Set access expiry date | 5 | Tested (API integration + web E2E) |
| M10-05 | Select information visible to sitter | 5 | Tested (API integration + web E2E) |
| M10-06 | Add feeding instructions | 5 | Tested (API integration + web E2E) |
| M10-07 | Add medication instructions | 5 | Tested (API integration + web E2E) |
| M10-08 | Add care tasks | 5 | Tested (API integration + web E2E) |
| M10-09 | Provide emergency contacts | 5 | Tested (API integration + web E2E) |
| M10-10 | Provide vet clinic details | 5 | Tested (API integration + web E2E) |
| M10-11 | Share important pet information | 5 | Tested (API integration + web E2E) |
| M10-12 | Review sitter access | 5 | Tested (API integration + web E2E) |
| M10-13 | Revoke access immediately | 5 | Tested (API integration + web E2E) |
| M10-14 | Sitter access automatically expires | 5 | Tested (API integration + web E2E) |
| M10-15 | No unrestricted household access for sitters | 5 | Tested (API integration + web E2E) |
| M10-16 | Sitter UI: pet photos | 5 | Tested (API integration + web E2E) |
| M10-17 | Sitter UI: feeding instructions | 5 | Tested (API integration + web E2E) |
| M10-18 | Sitter UI: medication instructions | 5 | Tested (API integration + web E2E) |
| M10-19 | Sitter UI: today's tasks | 5 | Tested (API integration + web E2E) |
| M10-20 | Sitter UI: emergency information | 5 | Tested (API integration + web E2E) |
| M10-21 | Sitter UI: veterinary contacts | 5 | Tested (API integration + web E2E) |
| M10-22 | Sitter UI: owner contact details | 5 | Tested (API integration + web E2E) |

## M11 — Shared care calendar

| ID | Requirement | Phase | Status |
|---|---|---|---|
| M11-01 | Shared care calendar | 4 | Tested (API + web E2E) · mobile Implemented |
| M11-02 | Event: vet appointments | 4 | Tested (API + web E2E) · mobile Implemented |
| M11-03 | Event: medication schedules | 4 | Tested (API + web E2E) · mobile Implemented |
| M11-04 | Event: vaccinations | 4 | Tested (API + web E2E) · mobile Implemented |
| M11-05 | Event: preventive-care tasks | 4 | Tested (API + web E2E) · mobile Implemented |
| M11-06 | Event: grooming appointments | 4 | Tested (API + web E2E) · mobile Implemented |
| M11-07 | Event: recurring care tasks | 5 | Tested — care tasks are reminders (calendar kind “task”) |
| M11-08 | Event: sitter assignments | 5 | Tested — sitter-only tasks appear only for the sitter, only inside the window |
| M11-09 | Event: custom reminders | 4 | Tested (API + web E2E) · mobile Implemented |
| M11-10 | Day view | 4 | Tested (API + web E2E) · mobile Implemented |
| M11-11 | Week view | 4 | Tested (API + web E2E) · mobile Implemented |
| M11-12 | Month view | 4 | Tested (API + web E2E) · mobile Implemented |
| M11-13 | Filter: pet | 4 | Tested (API + web E2E) · mobile Implemented |
| M11-14 | Filter: household member | 5 | Implemented — Activity feed filter by member; “Only mine” on tasks |
| M11-15 | Filter: event type | 4 | Tested (API + web E2E) · mobile Implemented |
| M11-16 | Filter: completion status | 4 | Tested (API + web E2E) · mobile Implemented |
| M11-17 | Event creation | 4 | Tested (API + web E2E) · mobile Implemented |
| M11-18 | Event editing | 4 | Tested (API + web E2E) · mobile Implemented |
| M11-19 | Event cancellation | 4 | Tested (API + web E2E) · mobile Implemented |
| M11-20 | Recurring events | 4 | Tested (API + web E2E) · mobile Implemented |
| M11-21 | Reminder configuration | 4 | Tested (API + web E2E) · mobile Implemented |
| M11-22 | Completion status | 4 | Tested (API + web E2E) · mobile Implemented |
| M11-23 | Notifications | 4 | Tested (API + web E2E) · mobile Implemented |
| M11-24 | Timezone support | 4 | Tested — household time zone; changing it keeps local times (T-CAL-08) |
| M11-25 | Correct recurring + DST handling | 4 | Tested — America/New_York March and November changes (T-CAL-02/03 + unit tests) |

## M12 — Pet Wallet: expenses & insurance

| ID | Requirement | Phase | Status |
|---|---|---|---|
| M12-01 | Pet Wallet financial area | 6 | Tested (API + web E2E) · mobile Implemented |
| M12-02 | Category: veterinary visits | 6 | Tested (API + web E2E) · mobile Implemented |
| M12-03 | Category: medication | 6 | Tested (API + web E2E) · mobile Implemented |
| M12-04 | Category: food | 6 | Tested (API + web E2E) · mobile Implemented |
| M12-05 | Category: grooming | 6 | Tested (API + web E2E) · mobile Implemented |
| M12-06 | Category: insurance premiums | 6 | Tested (API + web E2E) · mobile Implemented |
| M12-07 | Category: supplies | 6 | Tested (API + web E2E) · mobile Implemented |
| M12-08 | Category: preventive care | 6 | Tested (API + web E2E) · mobile Implemented |
| M12-09 | Category: emergency care | 6 | Tested (API + web E2E) · mobile Implemented |
| M12-10 | Category: custom | 6 | Tested — custom categories (add, archive, restore); standard ones always present · mobile Implemented |
| M12-11 | Expense field: pet | 6 | Tested (API + web E2E) · mobile Implemented |
| M12-12 | Expense field: amount | 6 | Tested (API + web E2E) · mobile Implemented |
| M12-13 | Expense field: currency | 6 | Tested — USD by default; other currencies are kept and shown separately, never mixed into totals |
| M12-14 | Expense field: date | 6 | Tested (API + web E2E) · mobile Implemented |
| M12-15 | Expense field: category | 6 | Tested (API + web E2E) · mobile Implemented |
| M12-16 | Expense field: provider/store | 6 | Tested (API + web E2E) · mobile Implemented |
| M12-17 | Expense field: description | 6 | Tested (API + web E2E) · mobile Implemented |
| M12-18 | Expense field: receipt or invoice | 6 | Tested — receipt linked from the confirmed Care Inbox document; opens the document |
| M12-19 | Expense field: payment notes | 6 | Tested (API + web E2E) · mobile Implemented |
| M12-20 | Manual expense entry | 6 | Tested (API + web E2E) · mobile Implemented |
| M12-21 | Invoice-based extraction with human confirmation | 6 (uses 3) | Tested — “Ready to add” from documents confirmed in Phase 3 (amount, date, clinic pre-filled; owner checks and saves; one expense per document) |
| M12-22 | Monthly spending | 6 | Tested (API + web E2E) · mobile Implemented |
| M12-23 | Yearly spending | 6 | Tested (API + web E2E) · mobile Implemented |
| M12-24 | Spending by category | 6 | Tested (API + web E2E) · mobile Implemented |
| M12-25 | Spending by pet | 6 | Tested (API + web E2E) · mobile Implemented |
| M12-26 | Expense history | 6 | Tested (API + web E2E) · mobile Implemented |
| M12-27 | Search | 6 | Tested (API + web E2E) · mobile Implemented |
| M12-28 | Filters | 6 | Tested (API + web E2E) · mobile Implemented |
| M12-29 | Reports | 6 | Tested — PDF report and CSV export for any filter (web) · mobile share sheet |
| M12-30 | Date ranges | 6 | Tested (API + web E2E) · mobile Implemented |
| M12-31 | Downloadable reports | 6 | Tested — CSV (spreadsheet formulas neutralized) and PDF · mobile share sheet |
| M12-32 | Distinguish actual vs estimated costs | 6 | Tested — “Paid” vs “Estimated”; estimates never count as spent; upcoming estimates shown separately |
| M12-33 | Insurance: company | 6 | Tested (API + web E2E, Family plan) · mobile Implemented |
| M12-34 | Insurance: policy number | 6 | Tested (API + web E2E, Family plan) · mobile Implemented |
| M12-35 | Insurance: policy start date | 6 | Tested (API + web E2E, Family plan) · mobile Implemented |
| M12-36 | Insurance: renewal date | 6 | Tested — renewal date with an optional reminder (category “money”) that also shows on the calendar |
| M12-37 | Insurance: premium | 6 | Tested (API + web E2E, Family plan) · mobile Implemented |
| M12-38 | Insurance: coverage details | 6 | Tested (API + web E2E, Family plan) · mobile Implemented |
| M12-39 | Insurance: deductible | 6 | Tested (API + web E2E, Family plan) · mobile Implemented |
| M12-40 | Insurance: reimbursement information | 6 | Tested (API + web E2E, Family plan) · mobile Implemented |
| M12-41 | Claim: reference | 6 | Tested (API + web E2E, Family plan) · mobile Implemented |
| M12-42 | Claim: date | 6 | Tested (API + web E2E, Family plan) · mobile Implemented |
| M12-43 | Claim: amount | 6 | Tested (API + web E2E, Family plan) · mobile Implemented |
| M12-44 | Claim: status | 6 | Tested (API + web E2E, Family plan) · mobile Implemented |
| M12-45 | Claim: reimbursement amount | 6 | Tested (API + web E2E, Family plan) · mobile Implemented |
| M12-46 | Insurance/claim notes | 6 | Tested (API + web E2E, Family plan) · mobile Implemented |
| M12-47 | Insurance related documents | 6 | Tested — documents linked to a policy (must belong to the same pet) |
| M12-48 | Never promise coverage/reimbursement | 6 | Tested — notice on every insurance and claim screen; PawPilot never states what is covered |
| M12-49 | Claim pack: select a pet | 6 | Tested (T-FIN-05 + web E2E) · mobile Implemented (share the PDF) |
| M12-50 | Claim pack: select invoices | 6 | Tested (T-FIN-05 + web E2E) · mobile Implemented (share the PDF) |
| M12-51 | Claim pack: select medical records | 6 | Tested (T-FIN-05 + web E2E) · mobile Implemented (share the PDF) |
| M12-52 | Claim pack: select prescriptions | 6 | Tested (T-FIN-05 + web E2E) · mobile Implemented (share the PDF) |
| M12-53 | Claim pack: select other supporting docs | 6 | Tested (T-FIN-05 + web E2E) · mobile Implemented (share the PDF) |
| M12-54 | Claim pack: organize chronologically | 6 | Tested — by document date, or a custom order you set |
| M12-55 | Claim pack: review document checklist | 6 | Tested — checklist: itemized invoice, medical record, prescriptions, insurer’s own form |
| M12-56 | Claim pack: generate downloadable PDF | 6 | Tested — one PDF: cover page (claim details, checklist, index with page numbers) then each PDF/image document |
| M12-57 | Claim pack: manually track claim status | 6 | Tested (T-FIN-05 + web E2E) · mobile Implemented (share the PDF) |
| M12-58 | No claim of automatic insurance submission | 6 | Tested — “PawPilot never submits a claim” shown with every Claim Pack action |

## M13 — Vet Visit Prep

| ID | Requirement | Phase | Status |
|---|---|---|---|
| M13-01 | Generate structured pre-appointment summary | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M13-02 | Section: pet profile | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M13-03 | Section: medical history | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M13-04 | Section: current medications | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M13-05 | Section: allergies | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M13-06 | Section: recent vet records | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M13-07 | Section: previous visits | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M13-08 | Section: owner observations | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M13-09 | Section: questions for the vet | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M13-10 | Section: relevant documents | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M13-11 | Section: recent weight history | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M13-12 | Choose sections | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M13-13 | Edit summary | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M13-14 | Add questions | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M13-15 | Remove sensitive/irrelevant info | 7 | Tested — remove any line, untick sections, own notes; removed lines stay out of PDF and links |
| M13-16 | Preview | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M13-17 | Download PDF | 7 | Tested — PDF from the same content (T-EXP-01); phone shares it |
| M13-18 | Share intentionally | 7 | Tested — private expiring link to a frozen copy, optional passcode, chosen documents (T-EXP-01) |
| M13-19 | Never share automatically | 7 | Tested — nothing leaves PawPilot until you download or make a link; Free plan refused (402) |

## M14 — Pet Health Passport

| ID | Requirement | Phase | Status |
|---|---|---|---|
| M14-01 | Pet Health Passport | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M14-02 | Pet photo | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M14-03 | Name | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M14-04 | Species and breed | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M14-05 | Important profile info | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M14-06 | Emergency contacts | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M14-07 | Veterinary clinic | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M14-08 | Allergies | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M14-09 | Current medications | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M14-10 | Vaccination records | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M14-11 | Important health information | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M14-12 | Selected supporting documents | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M14-13 | Downloadable PDF | 7 | Tested — PDF on Plus/Family; Free gets 402 with a plain sentence (T-EXP-02) |
| M14-14 | Controlled sharing | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M14-15 | Temporary share links | 7 | Tested — share links with optional passcode; chosen documents downloadable only if allowed (T-EXP-02) |
| M14-16 | Expiry dates | 7 | Tested — 1 to 90 days; expired links show “no longer available” (T-EXP-06) |
| M14-17 | Immediate revocation | 7 | Tested — “Turn off” on the passport, in Settings → Privacy, and per link (T-EXP-07) |
| M14-18 | Permission controls | 7 | Tested — needs “see health details”; sharing needs owner or “manage sharing”; documents need document access |
| M14-19 | Never public by default | 7 | Tested — reports are private until you make a link; share pages are noindex |

## M15 — Emergency Pet Card

| ID | Requirement | Phase | Status |
|---|---|---|---|
| M15-01 | Quick-access emergency card per pet | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M15-02 | Pet photo | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M15-03 | Pet name | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M15-04 | Emergency contact | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M15-05 | Veterinary clinic | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M15-06 | Emergency vet contact | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M15-07 | Allergies | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M15-08 | Current medications | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M15-09 | Important owner-entered notes | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M15-10 | Easy access from app | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M15-11 | Readable emergency layout | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M15-12 | Downloadable copy | 7 | Tested — PDF to print and a phone-sized PNG image (T-EXP-03) |
| M15-13 | Secure offline availability (mobile) | 7, 9 | Tested in the web build (offline after one load) · native phones: kept in the app’s private storage; real-device check in Phase 9 |
| M15-14 | Clear last-updated date | 7 | Tested — “information last updated” from the card, pet and medication changes |
| M15-15 | Not presented as substitute for emergency vet care | 7 | Tested — “For information only. In an emergency, call a veterinarian…” on card, PDF and image |

## M16 — Household responsibility matrix

| ID | Requirement | Phase | Status |
|---|---|---|---|
| M16-01 | Visual matrix: members × responsibilities | 5 | Tested (API integration + web E2E) |
| M16-02 | Responsibility: feeding | 5 | Tested (API integration + web E2E) |
| M16-03 | Responsibility: medication | 5 | Tested (API integration + web E2E) |
| M16-04 | Responsibility: grooming | 5 | Tested (API integration + web E2E) |
| M16-05 | Responsibility: walking | 5 | Tested (API integration + web E2E) |
| M16-06 | Responsibility: appointments | 5 | Tested (API integration + web E2E) |
| M16-07 | Responsibility: preventive care | 5 | Tested (API integration + web E2E) |
| M16-08 | Responsibility: pet-sitter duties | 5 | Tested (API integration + web E2E) |
| M16-09 | Show assigned person | 5 | Tested (API integration + web E2E) |
| M16-10 | Show task frequency | 5 | Tested (API integration + web E2E) |
| M16-11 | Show completion status | 5 | Tested (API integration + web E2E) |
| M16-12 | Show overdue status | 5 | Tested (API integration + web E2E) |
| M16-13 | Show upcoming responsibilities | 5 | Tested (API integration + web E2E) |
| M16-14 | Identify unassigned responsibilities | 5 | Tested (API integration + web E2E) |
| M16-15 | Identify overlapping assignments | 5 | Tested (API integration + web E2E) |

## M17 — Medication adherence history

| ID | Requirement | Phase | Status |
|---|---|---|---|
| M17-01 | Adherence history view | 4 | Tested (API + web E2E) · mobile Implemented |
| M17-02 | Scheduled reminders | 4 | Tested (API + web E2E) · mobile Implemented |
| M17-03 | Reminder delivery status where available | 4 | Tested — push delivery status from Expo receipts (stand-in) |
| M17-04 | Completed confirmations | 4 | Tested (API + web E2E) · mobile Implemented |
| M17-05 | Skipped confirmations | 4 | Tested (API + web E2E) · mobile Implemented |
| M17-06 | Missed reminders | 4 | Tested (API + web E2E) · mobile Implemented |
| M17-07 | Refill history | 4 | Tested (API + web E2E) · mobile Implemented |
| M17-08 | Unanswered reminder not treated as "not given" | 4 | Tested — “Not logged”, never “not given” (T-MED-04/08) |
| M17-09 | Easy to review | 4 | Tested (API + web E2E) · mobile Implemented |
| M17-10 | Export | 4/7 | Tested (API + web E2E) · mobile Implemented |

## M18 — Pet care handover report

| ID | Requirement | Phase | Status |
|---|---|---|---|
| M18-01 | Create handover report for family/caregiver/sitter | 5 | Tested (API integration + web E2E) |
| M18-02 | Pet profile | 5 | Tested (API integration + web E2E) |
| M18-03 | Feeding instructions | 5 | Tested (API integration + web E2E) |
| M18-04 | Medication instructions | 5 | Tested (API integration + web E2E) |
| M18-05 | Schedule | 5 | Tested (API integration + web E2E) |
| M18-06 | Important health info | 5 | Tested (API integration + web E2E) |
| M18-07 | Emergency contacts | 5 | Tested (API integration + web E2E) |
| M18-08 | Veterinary details | 5 | Tested (API integration + web E2E) |
| M18-09 | Upcoming appointments | 5 | Tested (API integration + web E2E) |
| M18-10 | Assigned responsibilities | 5 | Tested (API integration + web E2E) |
| M18-11 | Editing | 5 | Tested (API integration + web E2E) |
| M18-12 | Preview | 5 | Tested (API integration + web E2E) |
| M18-13 | Download | 5 | Tested (API integration + web E2E) |
| M18-14 | Controlled sharing | 5 | Tested (API integration + web E2E) |
| M18-15 | Expiration for temporary access | 5 | Tested (API integration + web E2E) |

## M19 — Pet care cost forecast

| ID | Requirement | Phase | Status |
|---|---|---|---|
| M19-01 | Planning tool for estimated expenses | 6 | Tested (API + web E2E) · mobile Implemented |
| M19-02 | Recurring expenses | 6 | Tested (API + web E2E) · mobile Implemented |
| M19-03 | Upcoming known expenses | 6 | Tested (API + web E2E) · mobile Implemented |
| M19-04 | User-entered medication costs | 6 | Tested — active medications are suggested with no price; you enter the cost |
| M19-05 | Insurance premiums | 6 | Tested — pre-filled from insurance premiums (monthly/quarterly/yearly) |
| M19-06 | Grooming | 6 | Implemented — grooming comes from repeating grooming expenses or is added by you |
| M19-07 | Routine care | 6 | Tested — vaccinations and preventive care due in the next 12 months are suggested (you enter the cost) |
| M19-08 | Custom expected costs | 6 | Tested (API + web E2E) · mobile Implemented |
| M19-09 | Estimated monthly totals | 6 | Tested (API + web E2E) · mobile Implemented |
| M19-10 | Estimated yearly totals | 6 | Tested (API + web E2E) · mobile Implemented |
| M19-11 | Clearly labeled as estimates | 6 | Tested — “Estimate — not a guarantee of future costs.” on every forecast |
| M19-12 | Owner changes assumptions | 6 | Tested (API + web E2E) · mobile Implemented |
| M19-13 | Compare estimated vs actual spending | 6 | Tested — each past month shows what you actually paid next to the estimate |

## M20 — Life-stage checklists

| ID | Requirement | Phase | Status |
|---|---|---|---|
| M20-01 | Checklist: puppy | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M20-02 | Checklist: adult dog | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M20-03 | Checklist: senior dog | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M20-04 | Checklist: kitten | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M20-05 | Checklist: adult cat | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M20-06 | Checklist: senior cat | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M20-07 | Content is general organizational guidance only | 7 | Tested — templates are organizing prompts; a unit test checks no doses or schedules |
| M20-08 | Mark items complete | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M20-09 | Add notes | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M20-10 | Set reminders | 7 | Tested — one-time reminder on a date you pick; shows in the calendar; retired when the item is done |
| M20-11 | Hide irrelevant tasks | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M20-12 | Review progress | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M20-13 | No invented medical schedules; doesn't replace vet advice | 7 | Tested — notice on every checklist; templates never set vaccine or treatment schedules |

## M21 — Smart search

| ID | Requirement | Phase | Status |
|---|---|---|---|
| M21-01 | Global search across authorized data | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M21-02 | Search pet profiles | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M21-03 | Search documents | 3/7 | Tested — titles, file names, tags, kind and the text inside documents |
| M21-04 | Search health records | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M21-05 | Search medications | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M21-06 | Search vaccinations | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M21-07 | Search appointments | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M21-08 | Search expenses | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M21-09 | Search insurance claims | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M21-10 | Search care tasks | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M21-11 | Search notes | 7 | Tested — pet notes and checklist notes |
| M21-12 | Keyword search | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M21-13 | Filters | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M21-14 | Pet-specific search | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M21-15 | Date ranges | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M21-16 | Document categories | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M21-17 | Relevant result previews | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M21-18 | Natural-language search where practical | 7 | Tested — Plus/Family; understood without AI (pet names, species, months, “last”, document kinds); meaning search inside documents when AI reading is on |
| M21-19 | Example: "Find the invoice from my last veterinary visit." | 7 | Tested — returns only the newest invoice for that pet (integration + web E2E) |
| M21-20 | Example: "Show all documents uploaded for my cat in September." | 7 | Tested (unit) — species, “documents” and the month are understood; the date used is the document date, else the upload date |
| M21-21 | Only authorized results | 7 | Tested — every query runs with your own database permissions (search authorization tests) |

## M22 — Care activity audit trail

| ID | Requirement | Phase | Status |
|---|---|---|---|
| M22-01 | Household & pet-care activity history | 1 (table), 5 (UI) | In progress (audit log tested; activity UI in Phase 5) |
| M22-02 | Track document uploads | 3 | Not started |
| M22-03 | Track document edits | 3 | Not started |
| M22-04 | Track record creation | 4 | Implemented (audit triggers on health tables) |
| M22-05 | Track record edits | 4 | Implemented (audit triggers + record edit history) |
| M22-06 | Track task completion | 5 | Tested (API integration + web E2E) |
| M22-07 | Track medication confirmation | 4 | Implemented (dose logs audited) |
| M22-08 | Track reminder changes | 4 | Implemented (reminder/medication changes audited) |
| M22-09 | Track appointment changes | 4 | Implemented (appointment changes audited) |
| M22-10 | Track member invitations | 5 | Tested (audit entries + Activity feed) |
| M22-11 | Track member removals | 5 | Tested (audit entries + Activity feed) |
| M22-12 | Track sitter access creation | 5 | Tested (audit entries + Activity feed) |
| M22-13 | Track sitter access expiration | 5 | Tested (audit entries + Activity feed) |
| M22-14 | Track access revocation | 5 | Tested (audit entries + Activity feed) |
| M22-15 | Track sharing events | 7 | Tested — every new share link is in the activity history (kind, expiry, number of documents; never the token) |
| M22-16 | Track important account changes | 1 | Tested |
| M22-17 | Entry: actor | 1 | Tested |
| M22-18 | Entry: action | 1 | Tested |
| M22-19 | Entry: affected record | 1 | Tested |
| M22-20 | Entry: timestamp | 1 | Tested |
| M22-21 | Entry: relevant details | 1 | Tested |
| M22-22 | No passwords/tokens/unnecessary sensitive data in audit logs | 1 | Tested |

## M23 — Lost Pet Information Pack

| ID | Requirement | Phase | Status |
|---|---|---|---|
| M23-01 | Pet photo | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M23-02 | Name | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M23-03 | Species | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M23-04 | Breed | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M23-05 | Color & identifying features | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M23-06 | Microchip number if provided | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M23-07 | Owner contact details | 7 | Tested — your phone (on by default) and email (off by default), each a switch |
| M23-08 | Emergency contact details | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M23-09 | Other owner-entered identifying info | 7 | Tested (API + web E2E) · mobile Tested (web build smoke) |
| M23-10 | Generate shareable document | 7 | Tested — public link; asks for your password first (T-EXP-05); turn it off when your pet is home |
| M23-11 | Generate downloadable document | 7 | Tested — printable flyer PDF with a large photo |
| M23-12 | Clear privacy controls | 7 | Tested — microchip number, phone, email and emergency contacts each optional; health details never shown |
| M23-13 | Not GPS/live tracking (copy) | 7 | Tested — “PawPilot doesn’t track pets’ locations” on the page, flyer and link |

## M24 — Vet Bill Rescue

| ID | Requirement | Phase | Status |
|---|---|---|---|
| M24-01 | Dedicated polished Vet Bill Rescue module | 6 | Tested (API + web E2E) · mobile Implemented |
| M24-02 | Financial/paperwork decision support, not diagnosis | 6 | Tested — disclaimer on every screen; safety checks on all generated wording |
| M24-A01 | Upload vet estimates | 6 | Tested — upload in the Care Inbox (Phase 3), open in Vet Bill Rescue as estimate / itemized bill / final invoice / treatment breakdown; or type it in |
| M24-A02 | Upload itemized bills | 6 | Tested — upload in the Care Inbox (Phase 3), open in Vet Bill Rescue as estimate / itemized bill / final invoice / treatment breakdown; or type it in |
| M24-A03 | Upload final invoices | 6 | Tested — upload in the Care Inbox (Phase 3), open in Vet Bill Rescue as estimate / itemized bill / final invoice / treatment breakdown; or type it in |
| M24-A04 | Upload treatment cost breakdowns | 6 | Tested — upload in the Care Inbox (Phase 3), open in Vet Bill Rescue as estimate / itemized bill / final invoice / treatment breakdown; or type it in |
| M24-A05 | Upload supporting documents | 6 | Tested — supporting documents attach to claims and assistance applications |
| M24-A06 | Extract clinic name | 6 | Tested with the AI stand-in — read in Phase 3, confirmed by you, then each line is sorted into a kind of charge. Accuracy on real bills not measured yet (needs your OpenAI key) |
| M24-A07 | Extract pet name | 6 | Implemented — the document is filed under a pet when uploaded; the pet name on the bill is shown for you to confirm in review |
| M24-A08 | Extract document date | 6 | Tested with the AI stand-in — read in Phase 3, confirmed by you, then each line is sorted into a kind of charge. Accuracy on real bills not measured yet (needs your OpenAI key) |
| M24-A09 | Extract procedure/service descriptions | 6 | Tested with the AI stand-in — read in Phase 3, confirmed by you, then each line is sorted into a kind of charge. Accuracy on real bills not measured yet (needs your OpenAI key) |
| M24-A10 | Extract itemized charges | 6 | Tested with the AI stand-in — read in Phase 3, confirmed by you, then each line is sorted into a kind of charge. Accuracy on real bills not measured yet (needs your OpenAI key) |
| M24-A11 | Extract medication costs | 6 | Tested with the AI stand-in — read in Phase 3, confirmed by you, then each line is sorted into a kind of charge. Accuracy on real bills not measured yet (needs your OpenAI key) |
| M24-A12 | Extract consultation fees | 6 | Tested with the AI stand-in — read in Phase 3, confirmed by you, then each line is sorted into a kind of charge. Accuracy on real bills not measured yet (needs your OpenAI key) |
| M24-A13 | Extract laboratory charges | 6 | Tested with the AI stand-in — read in Phase 3, confirmed by you, then each line is sorted into a kind of charge. Accuracy on real bills not measured yet (needs your OpenAI key) |
| M24-A14 | Extract taxes | 6 | Tested with the AI stand-in — read in Phase 3, confirmed by you, then each line is sorted into a kind of charge. Accuracy on real bills not measured yet (needs your OpenAI key) |
| M24-A15 | Extract additional fees | 6 | Tested with the AI stand-in — read in Phase 3, confirmed by you, then each line is sorted into a kind of charge. Accuracy on real bills not measured yet (needs your OpenAI key) |
| M24-A16 | Extract discounts | 6 | Tested with the AI stand-in — read in Phase 3, confirmed by you, then each line is sorted into a kind of charge. Accuracy on real bills not measured yet (needs your OpenAI key) |
| M24-A17 | Extract total amount | 6 | Tested with the AI stand-in — read in Phase 3, confirmed by you, then each line is sorted into a kind of charge. Accuracy on real bills not measured yet (needs your OpenAI key) |
| M24-A18 | Extract payment terms | 6 | Tested with the AI stand-in — payment terms and “not included” text are read word for word, confirmed by you, then filled into the estimate |
| M24-A19 | Human confirmation required | 6 | Tested — only confirmed details are used; nothing from an unconfirmed reading |
| M24-B01 | Explain what each item appears to represent | 6 | Tested — glossary of ~60 common charges (“This appears to be…”); optional AI for unknown wording only, with consent |
| M24-B02 | Explain what the charge means | 6 | Tested (API + web E2E) · mobile Implemented |
| M24-B03 | Identify unclear descriptions | 6 | Tested (API + web E2E) · mobile Implemented |
| M24-B04 | Identify entries needing clarification | 6 | Tested (API + web E2E) · mobile Implemented |
| M24-B05 | Flag items that appear duplicated for review | 6 | Tested — lines that look alike are flagged as a question, never as a mistake |
| M24-B06 | Estimate vs final invoice differences | 6 | Tested — line-by-line estimate vs final bill, with differences and a neutral summary |
| M24-B07 | Never declare fraud | 6 | Tested — safety filter rejects fraud/overcharge wording (AI replies that fail are dropped) |
| M24-B08 | Never claim procedure medically unnecessary | 6 | Tested — safety filter rejects “unnecessary”/“skip it” wording |
| M24-C01 | Compare multiple estimates side by side | 6 | Tested (API + web E2E) · mobile Implemented |
| M24-C02 | Compare service descriptions | 6 | Tested (API + web E2E) · mobile Implemented |
| M24-C03 | Compare procedure line items | 6 | Tested (API + web E2E) · mobile Implemented |
| M24-C04 | Compare medication charges | 6 | Tested (API + web E2E) · mobile Implemented |
| M24-C05 | Compare consultation charges | 6 | Tested (API + web E2E) · mobile Implemented |
| M24-C06 | Compare additional fees | 6 | Tested (API + web E2E) · mobile Implemented |
| M24-C07 | Compare taxes | 6 | Tested (API + web E2E) · mobile Implemented |
| M24-C08 | Compare exclusions | 6 | Tested (API + web E2E) · mobile Implemented |
| M24-C09 | Compare total estimated cost | 6 | Tested (API + web E2E) · mobile Implemented |
| M24-C10 | Compare missing/unclear details | 6 | Tested (API + web E2E) · mobile Implemented |
| M24-C11 | Lowest price ≠ medically equivalent notice | 6 | Tested — notice on every comparison |
| M24-C12 | No ranking by medical suitability | 6 | Tested — never ranked or sorted by price; no “best”/“recommended” wording |
| M24-D01 | Smart Vet Question Generator | 6 | Tested (API + web E2E) · mobile Implemented |
| M24-D02 | Q: itemized estimate? | 6 | Tested (API + web E2E) · mobile Implemented |
| M24-D03 | Q: estimate complete? | 6 | Tested (API + web E2E) · mobile Implemented |
| M24-D04 | Q: additional costs may arise? | 6 | Tested (API + web E2E) · mobile Implemented |
| M24-D05 | Q: alternative treatment approaches? | 6 | Tested (API + web E2E) · mobile Implemented |
| M24-D06 | Q: one-time vs recurring services? | 6 | Tested (API + web E2E) · mobile Implemented |
| M24-D07 | Q: follow-up appointment included? | 6 | Tested (API + web E2E) · mobile Implemented |
| M24-D08 | Q: medication costs included? | 6 | Tested (API + web E2E) · mobile Implemented |
| M24-D09 | Q: payment plans available? | 6 | Tested (API + web E2E) · mobile Implemented |
| M24-D10 | Q: explain a particular charge? | 6 | Tested (API + web E2E) · mobile Implemented |
| M24-D11 | Questions neutral and respectful | 6 | Tested — every suggested question passes the safety check; you can edit, add, answer, print and share |
| M24-E01 | Financial Assistance Finder by US ZIP | 6 | Tested — ZIP search (national, state and distance-based listings; GeoNames ZIP data, credited) · Search by ZIP Tested with verified listings. 43 candidate listings were researched from the organizations’ own pages but stay hidden until a directory editor verifies them |
| M24-E02 | Find low-cost veterinary clinics | 6 | Implemented — supported, but no low-cost clinic listings researched yet (needs owner/editor research) |
| M24-E03 | Find veterinary teaching hospitals | 6 | Implemented — curated directory (D-010 option a, free). Search by ZIP Tested with verified listings. 43 candidate listings were researched from the organizations’ own pages but stay hidden until a directory editor verifies them |
| M24-E04 | Find nonprofit vet assistance organizations | 6 | Implemented — curated directory (D-010 option a, free). Search by ZIP Tested with verified listings. 43 candidate listings were researched from the organizations’ own pages but stay hidden until a directory editor verifies them |
| M24-E05 | Find emergency vet financial assistance programs | 6 | Implemented — curated directory (D-010 option a, free). Search by ZIP Tested with verified listings. 43 candidate listings were researched from the organizations’ own pages but stay hidden until a directory editor verifies them |
| M24-E06 | Find orgs supporting owners with vet bills | 6 | Implemented — curated directory (D-010 option a, free). Search by ZIP Tested with verified listings. 43 candidate listings were researched from the organizations’ own pages but stay hidden until a directory editor verifies them |
| M24-E07 | Find clinics advertising payment plans | 6 | Implemented — curated directory (D-010 option a, free). Search by ZIP Tested with verified listings. 43 candidate listings were researched from the organizations’ own pages but stay hidden until a directory editor verifies them |
| M24-E08 | Find relevant local support resources | 6 | Implemented — supported, but no local listings researched yet (needs owner/editor research) |
| M24-E09 | Result: organization name | 6 | Tested (API + web E2E) · mobile Implemented |
| M24-E10 | Result: description | 6 | Tested (API + web E2E) · mobile Implemented |
| M24-E11 | Result: location/service area | 6 | Tested (API + web E2E) · mobile Implemented |
| M24-E12 | Result: website | 6 | Tested (API + web E2E) · mobile Implemented |
| M24-E13 | Result: contact details | 6 | Tested (API + web E2E) · mobile Implemented |
| M24-E14 | Result: eligibility information | 6 | Tested (API + web E2E) · mobile Implemented |
| M24-E15 | Result: application requirements | 6 | Tested (API + web E2E) · mobile Implemented |
| M24-E16 | Result: relevant source links | 6 | Tested (API + web E2E) · mobile Implemented |
| M24-E17 | Result: last-verified date | 6 | Tested (API + web E2E) · mobile Implemented |
| M24-E18 | Never invent organizations/programs/contacts/eligibility/funding | 6 | Tested — only human-verified listings are shown; nothing is generated; edits send a listing back for checking |
| M24-E19 | Verify results through trustworthy sources | 6 | Implemented — editor page (/admin/assistance) with source links, fresh password check and problem reports. All 43 candidates re-checked 2026-11-30 (40 ready for your review with notes and the hospital’s own page; 3 retired). Blocked on you: someone must press “Verified” before users see them |
| M24-E20 | State funding/eligibility/availability can change | 6 | Tested — notice on every result list and application |
| M24-F01 | Save a financial assistance program | 6 | Tested (T-FIN-08 + web E2E, every plan) · mobile Implemented |
| M24-F02 | Review application requirements | 6 | Tested (T-FIN-08 + web E2E, every plan) · mobile Implemented |
| M24-F03 | Create a checklist | 6 | Tested (T-FIN-08 + web E2E, every plan) · mobile Implemented |
| M24-F04 | Attach relevant invoices | 6 | Tested (T-FIN-08 + web E2E, every plan) · mobile Implemented |
| M24-F05 | Attach medical documents | 6 | Tested (T-FIN-08 + web E2E, every plan) · mobile Implemented |
| M24-F06 | Record application dates | 6 | Tested (T-FIN-08 + web E2E, every plan) · mobile Implemented |
| M24-F07 | Track application status | 6 | Tested (T-FIN-08 + web E2E, every plan) · mobile Implemented |
| M24-F08 | Store contact details | 6 | Tested (T-FIN-08 + web E2E, every plan) · mobile Implemented |
| M24-F09 | Add notes | 6 | Tested (T-FIN-08 + web E2E, every plan) · mobile Implemented |
| M24-F10 | Record follow-up dates | 6 | Tested — follow-up date with a reminder (and calendar entry) that stops when the application is closed |
| M24-F11 | Export application document pack | 6 | Tested — application pack PDF |
| M24-F12 | Never submit/share without explicit authorization | 6 | Tested — PawPilot never sends anything; notice shown |
| M24-G01 | Show estimated vet cost | 6 | Tested (API) · web + mobile Implemented |
| M24-G02 | Show actual billed amount | 6 | Tested (API) · web + mobile Implemented |
| M24-G03 | Show insurance reimbursement entered by user | 6 | Tested (API) · web + mobile Implemented |
| M24-G04 | Show financial assistance received | 6 | Tested (API) · web + mobile Implemented |
| M24-G05 | Show remaining out-of-pocket | 6 | Tested (API) · web + mobile Implemented |
| M24-G06 | Distinguish estimates from confirmed payments | 6 | Tested — every figure shows its source and whether it is an estimate or confirmed |
| M24-H01 | Dashboard action: upload an estimate | 6 | Tested (web E2E) · mobile Implemented |
| M24-H02 | Dashboard action: understand a bill | 6 | Tested (web E2E) · mobile Implemented |
| M24-H03 | Dashboard action: compare estimates | 6 | Tested (web E2E) · mobile Implemented |
| M24-H04 | Dashboard action: prepare questions | 6 | Tested (web E2E) · mobile Implemented |
| M24-H05 | Dashboard action: find financial assistance | 6 | Tested (web E2E) · mobile Implemented |
| M24-H06 | Dashboard action: track assistance applications | 6 | Tested (web E2E) · mobile Implemented |
| M24-H07 | Dashboard action: view vet cost history | 6 | Tested (web E2E) · mobile Implemented |
| M24-I01 | Never diagnose a pet | 6 | Tested — safety filter, fixed wording and plan of the screens |
| M24-I02 | Never declare a procedure unnecessary | 6 | Tested — safety filter, fixed wording and plan of the screens |
| M24-I03 | Never guarantee financial assistance | 6 | Tested — safety filter, fixed wording and plan of the screens |
| M24-I04 | Never guarantee insurance reimbursement | 6 | Tested — safety filter, fixed wording and plan of the screens |
| M24-I05 | Never promise a payment plan | 6 | Tested — safety filter, fixed wording and plan of the screens |
| M24-I06 | Never recommend delaying emergency care | 6 | Tested — safety filter, fixed wording and plan of the screens |
| M24-I07 | Never claim estimates medically equivalent based on price | 6 | Tested — safety filter, fixed wording and plan of the screens |
| M24-I08 | Never auto-submit claims/applications | 6 | Tested — no submit actions exist; notices on claim and application screens |
| M24-I09 | Urgent situations → contact vet/emergency hospital immediately | 6 | Tested — urgent-care notice first on Vet Bill Rescue and on any bill that mentions emergency/ICU/toxin |

## M25 — Notification center

| ID | Requirement | Phase | Status |
|---|---|---|---|
| M25-01 | Category: medication reminders | 4 | Tested (API + web E2E) · mobile Implemented |
| M25-02 | Category: appointment reminders | 4 | Tested (API + web E2E) · mobile Implemented |
| M25-03 | Category: vaccination reminders | 4 | Tested (API + web E2E) · mobile Implemented |
| M25-04 | Category: preventive-care reminders | 4 | Tested (API + web E2E) · mobile Implemented |
| M25-05 | Category: caregiver task reminders | 5 | Tested (engine + API integration) |
| M25-06 | Category: missed task notifications | 5 | Tested (engine + API integration) |
| M25-07 | Category: household invitations | 5 | Tested (engine + API integration) |
| M25-08 | Category: sitter access notifications | 5 | Tested (engine + API integration) |
| M25-09 | Category: document processing updates | 3 | Implemented — “Ready to review” / “We couldn’t read …” notification when reading finishes |
| M25-10 | Category: important account alerts | 1/4 | In progress — category and settings exist; first alerts arrive with later security features |
| M25-11 | Category: subscription alerts | 8 | Tested — welcome, won’t renew, payment problem (urgent), plan ended |
| M25-12 | Push notifications | 4 | Tested with an Expo stand-in (send, receipts, uninstalled-app cleanup) — real phones need your Expo/EAS project |
| M25-13 | In-app notifications | 4 | Tested (API + web E2E) · mobile Implemented |
| M25-14 | Email notifications where appropriate | 4 | Tested with a Resend stand-in — live sending needs your Resend key + domain |
| M25-15 | Read/unread status | 4 | Tested (API + web E2E) · mobile Implemented |
| M25-16 | Notification history | 4 | Tested (API + web E2E) · mobile Implemented |
| M25-17 | User preferences | 4 | Tested (API + web E2E) · mobile Implemented |
| M25-18 | Per-category settings | 4 | Tested (API + web E2E) · mobile Implemented |
| M25-19 | Quiet hours | 4 | Tested — non-urgent push held until quiet hours end; medication can bypass |
| M25-20 | Snooze | 4 | Tested — snooze 15 min / 1 hour |
| M25-21 | Timezone handling | 4 | Tested (API + web E2E) · mobile Implemented |
| M25-22 | Duplicate notification prevention | 4 | Tested — one notification per person per reminder stage (database unique key) |
| M25-23 | No unnecessary repetitive notifications | 4 | Tested — no late alerts for moments that passed before the schedule existed; one follow-up only |
| M25-24 | Respect user preferences | 4 | Tested (API + web E2E) · mobile Implemented |

## M26 — Global settings & support

| ID | Requirement | Phase | Status |
|---|---|---|---|
| M26-01 | Account: name | 1 | Tested |
| M26-02 | Account: email | 1 | Implemented |
| M26-03 | Account: profile photo | 1 | Tested (private avatars bucket; web + mobile; E2E upload) |
| M26-04 | Account: password | 1 | Implemented — needs live Supabase to test |
| M26-05 | Account: security | 1 | Implemented |
| M26-06 | Account: active sessions where practical | 1/10 | In progress (sign out everywhere done; device list not offered by Supabase API) |
| M26-07 | Household: members | 5 | Tested (API integration + web E2E; phone screens type-checked and bundled) |
| M26-08 | Household: roles | 5 | Tested (API integration + web E2E; phone screens type-checked and bundled) |
| M26-09 | Household: pet access | 5 | Tested (API integration + web E2E; phone screens type-checked and bundled) |
| M26-10 | Household: invitations | 5 | Tested (API integration + web E2E; phone screens type-checked and bundled) |
| M26-11 | Household: permissions | 5 | Tested (API integration + web E2E; phone screens type-checked and bundled) |
| M26-12 | Notifications: push preferences | 4 | Tested (API + web E2E) |
| M26-13 | Notifications: email preferences | 4 | Tested (needs Resend live to actually send) |
| M26-14 | Notifications: quiet hours | 4 | Tested (API + web E2E) |
| M26-15 | Notifications: timezone | 4 | Implemented (uses your profile time zone) |
| M26-16 | Notifications: reminder settings | 4 | Tested (API + web E2E) |
| M26-17 | Subscription: current plan | 8 | Tested — plan and status in plain words |
| M26-18 | Subscription: billing info where available | 8 | Tested — where it was bought and a link to change or cancel there |
| M26-19 | Subscription: entitlements | 8 | Tested — entitlements stored per household and shown as the plan |
| M26-20 | Subscription: renewal details | 8 | Tested — renews/ends/trial/grace dates in words |
| M26-21 | Subscription: upgrade | 8 | Implemented — buy in the app or on the website (when switched on); needs sandbox test |
| M26-22 | Subscription: downgrade | 8 | Tested — downgrade/expiry keeps data, Plus data read-only (D-094) |
| M26-23 | Subscription: cancellation | 8 | Tested — cancellation shows “You keep your plan until…”; cancel in the store or Paddle portal |
| M26-24 | Subscription: restore purchases on mobile | 8 | Implemented — “Restore purchases” on the phone + “Check again” on the website |
| M26-25 | Data & privacy: export data | 7 | Tested — ZIP with JSON + CSV per kind of record, documents and photos; password first; completeness test |
| M26-26 | Data & privacy: delete account | 1 | Tested |
| M26-27 | Data & privacy: privacy controls | 1 | Tested |
| M26-28 | Data & privacy: shared link management | 7 | Tested — Settings → Privacy lists every active link with “Turn off” (web and phone) |
| M26-29 | Data & privacy: connected services where applicable (Google/Apple sign-in, calendar feeds) | 1/4 | In progress (Google/Apple sign-in shown when configured) |
| M26-30 | Help: help center | 7/11 | Tested — public /help with 8 articles, also in the phone app’s Help screen |
| M26-31 | Help: contact support | 1 | Tested |
| M26-32 | Help: FAQs | 11 | Not started |
| M26-33 | Help: report a problem | 1 | Tested |
| M26-34 | Help: feedback | 1 | Tested |
| M26-35 | Help: privacy policy | 1/11 | Implemented (draft) |
| M26-36 | Help: terms of service | 1/11 | Implemented (draft) |

## SUB — Subscription & pricing architecture (§20)

| ID | Requirement | Phase | Status |
|---|---|---|---|
| SUB-01 | Flexible subscription system | 8 | Tested — plans in one config, entitlements from RevenueCat |
| SUB-02 | Free: one pet | 8 (limits enforced from Phase 2 via config) | Tested (DB-enforced) |
| SUB-03 | Free: basic pet profile | 2 | Not started |
| SUB-04 | Free: basic manual health records | 4 | Implemented (available on every plan today) |
| SUB-05 | Free: basic reminders | 4 | Implemented (available on every plan today) |
| SUB-06 | Free: limited document storage | 3 | Not started |
| SUB-07 | Free: basic care management | 4 | Implemented (available on every plan today) |
| SUB-08 | Plus: proposed $2.50/month | 8 | Assumed $2.99/month or $24.99/year (D-007) — set in the stores |
| SUB-09 | Plus: AI extraction allowance | 3/8 | Not started |
| SUB-10 | Plus: AI assistant allowance | 3/8 | Not started |
| SUB-11 | Plus: searchable document management | 3 | Not started |
| SUB-12 | Plus: advanced reminders | 4 | Not started — reminder features are on every plan until subscriptions (Phase 8) decide what is Plus-only |
| SUB-13 | Plus: expense tracking | 6 | Tested — expenses, forecast and Vet Bill Rescue need Plus or Family (DB trigger + 402); Assistance Finder free |
| SUB-14 | Plus: vet visit preparation | 7 | Tested — Vet Visit Prep needs Plus or Family (DB trigger + 402) |
| SUB-15 | Plus: downloadable pet reports | 7 | Tested — passport PDF and links need Plus or Family; Emergency card and Lost Pet pack stay free |
| SUB-16 | Plus: additional smart features | 7 | Tested — searching in everyday words needs Plus or Family; keyword search is free |
| SUB-17 | Family: proposed $5.99/month | 8 | Assumed $5.99/month or $49.99/year (D-007) |
| SUB-18 | Family: multiple pets up to configurable limit | 8 | Tested — Family limits from the plan config |
| SUB-19 | Family: additional household members | 8 | Tested — Family limits from the plan config |
| SUB-20 | Family: advanced caregiver coordination | 5 | Tested — task assignment and sitter windows are refused below the Family plan (DB trigger + 402) |
| SUB-21 | Family: temporary sitter mode | 5 | Tested — Sitter Mode needs the Family plan (DB trigger + 402) |
| SUB-22 | Family: insurance organization | 6 | Tested — insurance and Claim Pack need the Family plan (DB trigger + 402) |
| SUB-23 | Family: higher AI allowance | 8 | Tested — Family limits from the plan config |
| SUB-24 | Family: advanced reports | 7 | Implemented — Family has every Plus report; no Family-only report yet (to decide with Phase 8) |
| SUB-25 | Family: more document storage | 8 | Tested — Family limits from the plan config |
| SUB-26 | All limits in central configuration | 1 | Tested |
| SUB-27 | No hard-coded limits across app | 1+ | Tested |
| SUB-28 | Monthly billing | 8 | Tested (API + web E2E; webhooks simulated) · store/Paddle sandbox needs your accounts |
| SUB-29 | Annual billing when configured | 8 | Tested (API + web E2E; webhooks simulated) · store/Paddle sandbox needs your accounts |
| SUB-30 | Trial support if enabled | 8 | Tested — trials shown from the store’s offer; “Free trial until …” |
| SUB-31 | Entitlement management | 8 | Tested (API + web E2E; webhooks simulated) · store/Paddle sandbox needs your accounts |
| SUB-32 | Upgrade | 8 | Implemented — needs store/Paddle sandbox test |
| SUB-33 | Downgrade | 8 | Tested — read-only after downgrade, enforced in the database |
| SUB-34 | Cancellation | 8 | Tested (API + web E2E; webhooks simulated) · store/Paddle sandbox needs your accounts |
| SUB-35 | Restore purchases | 8 | Implemented — phone “Restore purchases”; server sync tested |
| SUB-36 | Payment failure handling | 8 | Tested — grace period keeps the plan; banner + notification |
| SUB-37 | Expiration handling | 8 | Tested — expiry returns to Free, data kept |
| SUB-38 | Server-side verification | 8 | Tested — webhook + re-read from RevenueCat; sandbox ignored in production |
| SUB-39 | Cross-platform entitlement sync | 8 | Tested — one customer per household; transfers |
| SUB-40 | Don't bypass Apple/Google billing requirements | 8 | Implemented — app purchases use Apple/Google billing; the website sells on the web only; no in-app links to web checkout |
| SUB-41 | Verify store policies & payment-provider eligibility before implementation | 8 | Done — Paddle/Stripe Canada eligibility, RevenueCat Paddle support, Apple US link-out rules checked 2026-12-03 (BILLING_SETUP) |
| SUB-42 | Per-plan AI limits | 3 | Not started |
| SUB-43 | Document-processing limits | 3 | Not started |
| SUB-44 | AI request tracking | 3 | Not started |
| SUB-45 | Token usage tracking | 3 | Not started |
| SUB-46 | Cost estimation | 3 | Not started |
| SUB-47 | AI rate limiting | 3 | Not started |
| SUB-48 | Abuse prevention | 3 | Not started |
| SUB-49 | Clear usage messages | 3 | Not started |
| SUB-50 | Graceful handling at limits | 3 | Not started |
| SUB-51 | No unlimited AI without cost control | 3 | Not started |

## DB — Required data model (§21)

| ID | Requirement | Phase | Status |
|---|---|---|---|
| DB-01 … DB-49 | Tables 1–49 (`profiles` … `user_notification_preferences`) — each designed in DATABASE_DESIGN.md (tagged [R1]–[R49]) | 1–8 (each in its feature phase) | Designed; migrations Not started |
| DB-50 | Normalized, maintainable PostgreSQL design | 0 | Implemented (design) |
| DB-51 | Per table: PKs, FKs, types, required/nullable, unique, indexes, relationships, timestamps, deletion behavior, tenant ownership | 0 | Implemented (design) |
| DB-52 | Use database migrations | 1 | Tested |
| DB-53 | No frontend filtering as security boundary | 1 | Tested |
| DB-54 | Proper timestamps & timezone handling | 1 | Tested |
| DB-55 | Soft deletion only where justified | 1 | Implemented (design) |
| DB-56 | Defined account deletion & data removal | 0/1 | In progress (purge function tested; scheduled job pending) |

Per-table migration tracker (status updated per phase):

| # | Table | Phase | Status | | # | Table | Phase | Status |
|---|---|---|---|---|---|---|---|---|
| 1 | profiles | 1 | Tested | | 26 | expense_categories | 6 | Tested (RLS pgTAP + API) |
| 2 | households | 1 | Tested | | 27 | insurance_policies | 6 | Tested (RLS pgTAP + API) |
| 3 | household_members | 1 | Tested | | 28 | insurance_claims | 6 | Tested (RLS pgTAP + API) |
| 4 | household_invitations | 5 | Tested (RLS pgTAP + API) | | 29 | claim_documents | 6 | Tested (RLS pgTAP + API) |
| 5 | pets | 2 | Tested (vet links, archive, photo, plan limit) | | 30 | vet_estimates | 6 | Tested (RLS pgTAP + API) |
| 6 | pet_permissions | 1 | Tested | | 31 | vet_estimate_items | 6 | Tested (RLS pgTAP + API) |
| 7 | pet_documents | 3 | Tested | | 32 | vet_bill_analyses | 6 | Tested (RLS pgTAP + API) |
| 8 | document_extractions | 3 | Tested | | 33 | estimate_comparisons | 6 | Tested (RLS pgTAP + API) |
| 9 | extraction_review_events | 3 | Tested | | 34 | financial_assistance_programs | 6 | Tested (RLS pgTAP + API) |
| 10 | health_records | 4 | Tested (RLS pgTAP + API) | | 35 | assistance_applications | 6 | Tested (RLS pgTAP + API) |
| 11 | medications | 4 | Tested (RLS pgTAP + API) | | 36 | assistance_application_documents | 6 | Tested (RLS pgTAP + API) |
| 12 | medication_schedules | 4 | Tested (RLS pgTAP + API) | | 37 | health_passports | 7 | Tested (RLS pgTAP + API) |
| 13 | medication_logs | 4 | Tested (RLS pgTAP + API) | | 38 | share_links | 5 | Tested (snapshot, passcode, expiry, revocation, access log) |
| 14 | vaccinations | 4 | Tested (RLS pgTAP + API) | | 39 | emergency_cards | 7 | Tested (RLS pgTAP + API) |
| 15 | preventive_care | 4 | Tested (RLS pgTAP + API) | | 40 | care_handover_reports | 5 | Tested (RLS pgTAP + API) |
| 16 | appointments | 4 | Tested (RLS pgTAP + API) | | 41 | cost_forecasts | 6 | Tested (RLS pgTAP + API) |
| 17 | calendar_events | 4 | Tested (RLS pgTAP + API) | | 42 | life_stage_checklists | 7 | Tested (RLS pgTAP + API) |
| 18 | reminders | 4 | Tested (RLS pgTAP + API) | | 43 | checklist_items | 7 | Tested (RLS pgTAP + API) |
| 19 | notifications | 4 | Tested (RLS pgTAP + API) | | 44 | audit_logs | 1 | Tested |
| 20 | care_tasks | 5 | Tested (RLS pgTAP + API) | | 45 | subscriptions | 1 | Tested |
| 21 | task_assignments | 5 | Tested (RLS pgTAP + API) | | 46 | subscription_entitlements | 1 | Implemented |
| 22 | task_completions | 5 | Tested (RLS pgTAP + API) | | 47 | ai_usage_logs | 3 | Tested |
| 23 | sitter_access | 5 | Tested (window rules, plan gate, notifications) | | 48 | support_requests | 1 | Tested |
| 24 | sitter_instructions | 5 | Tested (RLS pgTAP + API) | | 49 | user_notification_preferences | 4 | Tested (RLS pgTAP + API) |
| 25 | expenses | 6 | Tested (RLS pgTAP + API) | | + | supporting tables: contacts, weight_measurements (Phase 2) · upload sessions, document_duplicates, confirmed_items, document_chunks, jobs, usage_counters, assistant conversations/messages (Phase 3) · reminder_occurrences, … (later) | per feature | Phase 2 + Phase 3 tables Tested; later ones Not started |

## SEC — Security & privacy (§22)
Items SEC-01 … SEC-28 correspond one-to-one with SECURITY_PLAN §12 (RLS; household access; pet access; roles; private buckets; signed URLs; server-side authz; server-side AI; input validation; file type validation; file size limits; rate limiting; secure invitations; expiring sitter access; immediate revocation; secure share links; share-link expiration; audit logging; subscription verification; account deletion workflow; data export; IDOR protection; prompt-injection protection; malicious uploads; no secrets in frontend; no keys in GitHub; no sensitive data in logs; secure env vars). Plus:

| ID | Requirement | Phase | Status |
|---|---|---|---|
| SEC-01…28 | See SECURITY_PLAN §12 | 1–10 | In progress — Tested in Phase 1: #1 RLS, #2 household access, #3 pet access, #4 roles, #5 private buckets, #7 server-side authz, #9 input validation, #12 rate limiting, #14/#15 sitter expiry & revocation (DB), #18 audit logging, #22 IDOR, #25 no secrets in client bundles. Implemented: #26 gitleaks config, #27 log scrubbing, #28 env handling. Others: later phases |
| SEC-29 | Uploaded documents treated as untrusted input, never instructions | 3 | Not started |
| SEC-30 | AI cannot execute commands/access systems from document content | 3 | Not started |
| SEC-31 | Never expose private documents via public URLs | 3 | Not started |
| SEC-32 | Changing an ID never retrieves another household's data | 1+ | Tested (Phase 1 tables) |
| SEC-33 | Privacy-conscious design for US obligations; no compliance claims without review | 11 | Not started |

## UX — UI/UX design (§23)

| ID | Requirement | Phase | Status |
|---|---|---|---|
| UX-01 | Premium consumer feel; not a generic admin dashboard | 1+ | In progress |
| UX-02 | Principles: clean, modern, warm, trustworthy, friendly, premium, easy, accessible, consistent | 1+ | Not started |
| UX-03 | Cohesive visual design system | 1 | Implemented |
| UX-04 | Color palette | 1 | Tested |
| UX-05 | Typography | 1 | Implemented |
| UX-06 | Font sizes | 1 | Implemented |
| UX-07 | Spacing | 1 | Implemented |
| UX-08 | Border radius | 1 | Implemented |
| UX-09 | Shadows | 1 | Implemented |
| UX-10 | Icons | 1 | Implemented |
| UX-11 | Buttons | 1 | Implemented |
| UX-12 | Form elements | 1 | Implemented |
| UX-13 | Cards | 1 | Implemented |
| UX-14 | Tables | 1 | Not started |
| UX-15 | Navigation | 1 | Implemented |
| UX-16 | Modals | 1 | Implemented |
| UX-17 | Toasts | 1 | Not started (inline success alerts used for now) |
| UX-18 | Loading states | 1 | Implemented |
| UX-19 | Empty states | 1 | Implemented |
| UX-20 | Error states | 1 | Implemented |
| UX-21 | Confirmation dialogs | 1 | Implemented |
| UX-22 | Pet photography/illustrations only where valuable | 1+ | Not started |
| UX-23 | Avoid clutter | all | Not started |
| UX-24 | Clear navigation & logical hierarchy | 2 | Not started |
| UX-25 | Web nav: Dashboard | 2 | Not started |
| UX-26 | Web nav: My Pets | 2 | Not started |
| UX-27 | Web nav: Care Inbox | 3 | Not started |
| UX-28 | Web nav: Health Records | 4 | Tested — “Health” in the web menu (per-pet health hub) |
| UX-29 | Web nav: Medications | 4 | Tested — Medications live inside Health |
| UX-30 | Web nav: Calendar | 4 | Tested — “Calendar” in the web menu; mobile Calendar tab |
| UX-31 | Web nav: Family & Caregivers | 5 | Tested (nav item; sitters get a focused “Sitter Mode” nav) |
| UX-32 | Web nav: Pet Wallet | 6 | Not started |
| UX-33 | Web nav: Vet Bill Rescue | 6 | Not started |
| UX-34 | Web nav: Reports | 7 | Implemented — reports live on each pet’s page (“Reports and checklists”); the nav gained Search (D-088) |
| UX-35 | Web nav: Settings | 1 | Implemented |
| UX-36 | Mobile navigation adapted (bottom tabs), not a copied sidebar | 2 | Implemented |
| UX-37 | Every important action has a working interaction | all | In progress |
| UX-38 | No buttons that do nothing (nav items hidden until their phase ships) | all | Tested |
| UX-39 | No placeholder charts / fake activity in production | all | Implemented |
| UX-40 | Skeleton loading | all | Implemented |
| UX-41 | Error handling | all | Implemented |
| UX-42 | Empty states | all | Implemented |
| UX-43 | Success feedback | all | Implemented |

## PIPE — Document & AI pipeline (§24)

| ID | Requirement | Phase | Status |
|---|---|---|---|
| PIPE-01 | User uploads | 3 | Tested (API tests, AI stand-in) |
| PIPE-02 | Validate file | 3 | Tested (API tests, AI stand-in) |
| PIPE-03 | Store privately | 3 | Tested (API tests, AI stand-in) |
| PIPE-04 | Create DB record | 3 | Tested (API tests, AI stand-in) |
| PIPE-05 | Queue processing | 3 | Tested (API tests, AI stand-in) |
| PIPE-06 | Extract text/OCR | 3 | Tested for PDFs with text; photos/scans are read by the AI model (live run pending) |
| PIPE-07 | Classify document | 3 | Tested (API tests, AI stand-in) |
| PIPE-08 | Identify relevant pet | 3 | Tested (API tests, AI stand-in) |
| PIPE-09 | Extract structured fields | 3 | Tested (API tests, AI stand-in) |
| PIPE-10 | Validate extracted fields | 3 | Tested (API tests, AI stand-in) |
| PIPE-11 | Store extraction results separately | 3 | Tested (API tests, AI stand-in) |
| PIPE-12 | Display results for review | 3 | Tested (API + end-to-end, AI stand-in) |
| PIPE-13 | Allow corrections | 3 | Tested (API + end-to-end, AI stand-in) |
| PIPE-14 | User confirms | 3 | Tested (API + end-to-end, AI stand-in) |
| PIPE-15 | Create approved records | 3 | Tested (API tests, AI stand-in) |
| PIPE-16 | Create reminders only when appropriate & confirmed | 3–4 | Tested — confirmed details wait in “Ready to add”; reminders are created only when the owner adds them |
| PIPE-17 | Preserve source document reference | 3 | Tested (API tests, AI stand-in) |
| PIPE-18 | Log processing status | 3 | Tested (API tests, AI stand-in) |
| PIPE-19 | Status: Uploaded | 3 | Tested (API tests, AI stand-in) |
| PIPE-20 | Status: Queued | 3 | Tested (API tests, AI stand-in) |
| PIPE-21 | Status: Processing | 3 | Tested (API tests, AI stand-in) |
| PIPE-22 | Status: Review required | 3 | Tested (API tests, AI stand-in) |
| PIPE-23 | Status: Confirmed | 3 | Tested (API tests, AI stand-in) |
| PIPE-24 | Status: Failed | 3 | Tested (API tests, AI stand-in) |
| PIPE-25 | Status: Archived | 3 | Tested (API tests, AI stand-in) |
| PIPE-26 | Handle unsupported documents | 3 | Tested (API tests, AI stand-in) |
| PIPE-27 | Handle poor image quality | 3 | Implemented — low-confidence values are flagged for review |
| PIPE-28 | Handle multiple pages | 3 | Tested (API tests, AI stand-in) |
| PIPE-29 | Handle duplicate uploads | 3 | Tested (API tests, AI stand-in) |
| PIPE-30 | Handle partial extraction | 3 | Tested (API tests, AI stand-in) |
| PIPE-31 | Handle incorrect pet association | 3 | Tested (API tests, AI stand-in) |
| PIPE-32 | Handle AI timeouts | 3 | Tested (API tests, AI stand-in) |
| PIPE-33 | Handle OCR errors | 3 | Implemented — unreadable values are flagged; failures shown plainly |
| PIPE-34 | Handle API errors | 3 | Tested (API tests, AI stand-in) |
| PIPE-35 | Retry attempts | 3 | Tested (API tests, AI stand-in) |
| PIPE-36 | User cancellation | 3 | Tested (API tests, AI stand-in) |
| PIPE-37 | Never pretend processing succeeded | 3 | Tested (API tests, AI stand-in) |

## API — Backend requirements (§25)

| ID | Requirement | Phase | Status |
|---|---|---|---|
| API-01 | Secure API/server function for every major operation | 1+ | In progress |
| API-02 | Authentication checks | 1 | Tested |
| API-03 | Authorization checks | 1 | Tested |
| API-04 | Input schemas | 1 | Tested |
| API-05 | Output schemas | 1 | Implemented |
| API-06 | Consistent error handling | 1 | Tested |
| API-07 | Pagination | 1 | Tested (API tests, AI stand-in) |
| API-08 | Filtering | 1 | Tested (API tests, AI stand-in) |
| API-09 | Sorting | 1 | Tested (API tests, AI stand-in) |
| API-10 | Rate limits | 1 | Tested |
| API-11 | Transactions where needed | 1 | Tested |
| API-12 | Audit logging | 1 | Tested |
| API-13 | Secure file access | 3 | Tested (API tests, AI stand-in) (permission-checked file, page and thumbnail routes) |
| API-14 | AI request validation | 3 | Tested (API tests, AI stand-in) (strict JSON schema + server-side validation) |
| API-15 | Subscription checks | 1 (scaffold), 8 | In progress |
| API-16 | Usage limits | 3 | Tested (API tests, AI stand-in) (monthly allowances + site-wide spending cut-off) |
| API-17 | Privileged DB ops server-side only | 1 | Tested |
| API-18 | No service-role/privileged keys to client | 1 | Tested |

## PERF — Performance & reliability (§26)

| ID | Requirement | Phase | Status |
|---|---|---|---|
| PERF-01 | Database indexes | 1+ | Implemented |
| PERF-02 | Efficient queries | 1+ | Implemented |
| PERF-03 | Pagination | 1+ | Tested (API tests, AI stand-in) |
| PERF-04 | Lazy loading where useful | 2+ | Implemented (document pages load one at a time) |
| PERF-05 | Image optimization | 2 | Tested (photos shrunk on device, re-encoded to 1024px + 256px thumbnail on server) |
| PERF-06 | File upload progress | 3 | Implemented (web and mobile progress bars) |
| PERF-07 | Caching where appropriate | 2+ | Implemented (private caching of thumbnails and page pictures) |
| PERF-08 | Retry handling | 3 | Tested (API tests, AI stand-in) |
| PERF-09 | Graceful API failure states | 1+ | Tested |
| PERF-10 | Background document processing | 3 | Tested (API tests, AI stand-in) |
| PERF-11 | Notification deduplication | 4 | Tested (API + web E2E) |
| PERF-12 | Monitoring & error reporting (Sentry) | 1 | Blocked — needs a Sentry account (owner step; see SERVICES_AND_COSTS) |
| PERF-13 | Database backup strategy | 11 | Not started |
| PERF-14 | Environment separation | 1 | Implemented |
| PERF-15 | No sacrifice of correctness/privacy for performance | all | Not started |

## A11Y — Accessibility & usability (§27)

| ID | Requirement | Phase | Status |
|---|---|---|---|
| A11Y-01 | Readable text | 1 | Tested |
| A11Y-02 | Appropriate contrast (token contrast tests) | 1 | Tested |
| A11Y-03 | Keyboard navigation on website | 1+ | Tested |
| A11Y-04 | Screen-reader labels | 1+ | Tested |
| A11Y-05 | Accessible controls | 1+ | Tested |
| A11Y-06 | Clear validation messages | 1+ | Tested |
| A11Y-07 | Touch-friendly mobile controls | 1+ | Implemented |
| A11Y-08 | Large enough interactive areas (44×44 pt) | 1+ | Implemented |
| A11Y-09 | Consistent navigation | 2 | Not started |
| A11Y-10 | Understandable language | all | Implemented |
| A11Y-11 | Plain English customer-facing language | all | Implemented |
| A11Y-12 | Avoid technical terminology in UI | all | Implemented |

## TEST — Testing requirements (§28)

| ID | Test | Phase | Status |
|---|---|---|---|
| T-AUTH-01…07 | Register · Verify email · Login · Logout · Password reset · Session expiration · Unauthorized access | 1 | Unauthorized access: Tested. Others: Blocked — need a Supabase dev project (form validation & error paths tested) |
| T-PET-01…05 | Create · Edit · Delete/archive · Multiple pets · Pet permissions | 2 | Tested (Phase 2 API + end-to-end) |
| T-DOC-01…10 | Upload PDF · Upload image · Invalid file · Large file · Extraction success · Extraction failure · Human correction · Human confirmation · Duplicate detection · Private file access | 3 | Tested (21 API + 4 end-to-end tests, AI stand-in) |
| T-AI-01…07 | Correct pet context · Source references · Missing info · Uncertain extraction · Prompt injection · Unauthorized data access · Medical safety boundaries | 3 | Tested with the AI stand-in (app-side checks). Evaluation with the real model on sample documents: Blocked — needs your OpenAI key (with budget) and anonymized samples |
| T-MED-01…08 | Create · Schedule reminders · Mark completed · Mark skipped · Missed reminder · End date · Refill reminder · Caregiver permissions | 4–5 | Tested for Phase 4 (API integration T-MED-01…08 + web E2E); caregiver *assignment* parts come in Phase 5 |
| T-CAL-01…09 | Create appointment · Edit appointment · Recurring event · Timezone · DST transition · Notification delivery · Quiet hours · Snooze · Duplicate prevention | 4 | Tested (API integration T-CAL-01…09, DST unit tests, web E2E) |
| T-HH-01…08 | Invite · Accept · Revoke invite · Change role · Remove member · Pet-specific permissions · Expired sitter access · Immediate revocation | 5 | Tested (API integration T-HH-01…08, 44 pgTAP incl. before/during/after/revoked sitter window, 6 web E2E journeys) |
| T-FIN-01…08 | Add expense · Update expense · Category totals · Insurance info · Claim pack generation · Vet estimate extraction · Estimate comparison · Assistance application tracking | 6 | Tested (12 API integration tests incl. T-FIN-01…08, 50 pgTAP checks, 3 web E2E journeys on desktop + phone). Bill-explanation safety tested with an AI stand-in returning unsafe wording |
| T-EXP-01…07 | Vet Visit Prep PDF · Passport PDF · Emergency card · Handover report · Lost Pet pack · Share-link expiration · Share-link revocation | 5–7 | #4 (handover PDF), #6 and #7 (share-link expiry, revocation, passcode) Tested in Phase 5; others in their phases |
| T-SUB-01…09 | Free plan · Upgrade · Downgrade · Cancellation · Expiration · Restore purchase · Failed payment · Usage limit · Server-side entitlement validation | 8 | Tested (API: webhooks, sync, grace, expiry, read-only, usage; pgTAP; web E2E) · purchase/restore in real stores need sandbox accounts |
| T-SEC-01…08 | Can't access another user's pet · another household's documents · sitter restricted info · expired invite · expired share link · revoked share link · frontend manipulation bypass · subscription limit bypass | 1–10 | All eight Tested (#4 expired invite, #5/#6 share links added in Phase 5) |
| T-GEN-01 | Automated tests wherever practical; manual tests documented | all | In progress |
| T-GEN-02 | Feature not complete just because page renders | all | Implemented |

## PH — Phase gates (§29)

| ID | Gate | Status |
|---|---|---|
| PH-00 | Phase 0 plan approved by owner | Approved by owner ("start building") |
| PH-01…PH-11 | Each phase: implement → test → milestone report (9-point) → owner approval before next | Phase 1–5 milestone reports delivered — owner asked for Phase 6 next; Phase 6 report delivered |
| PH-12 | Verify store & payment policies before launch | Not started |
| PH-13 | Fix all critical & high-priority issues (Phase 10) | Not started |
| PH-14 | Phase 11 launch prep items (prod DB, env vars, web deploy, domain, builds, icons, splash, screenshots, store descriptions, privacy policy, terms, support info, App Store prep, Google Play prep, monitoring, backups, incident response) | In progress — free test deployment ready: `docs/DEPLOY.md`, manual "Deploy database" and "Build Android test app" workflows, in-database scheduler (pg_cron/Vault), health check reports schema + jobs. Production (paid plans, domain, store builds, monitoring, backups) not started. |
| PH-15 | Never claim an app is published until live after store review | — |

## RULE — Working rules (§30) — standing commitments
RULE-01…20 (no omissions, no silent simplification, no static mockups for functional features, no dead buttons, no fake production data, no fake AI responses, no hard-coded user records, no exposed secrets, no authorization bypass, no skipped migrations, no skipped tests, no unverified completion claims, no assumed integrations, no invented API capabilities, no false automation claims, no out-of-bounds medical claims, no security shortcuts, no unexplained overwrites, no purchases without approval, no public deploys/publishing/charges without approval) — applied to every phase; verified in each milestone report. Beginner-friendly instructions and 9-point progress reports at every milestone (RULE-21, RULE-22). Never ask for API keys in chat (RULE-23).
