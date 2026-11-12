# Phase 1 — Foundation · Milestone report

**Date:** 2026-11-12 · **Status:** built and tested locally; waiting on your accounts for live testing and on your review before Phase 2.

Defaults applied because the open decisions weren't answered (all reversible, logged in `DECISIONS.md`): web + mobile together each phase (D-013), reference-image design minus Shop/Services/Bookings and health badges (D-015), 18+ account holders / 13+ invitees (D-018).

---

## 1. What was implemented

**Repository & tooling**
- Monorepo: `apps/web` (Next.js 16), `apps/mobile` (Expo SDK 58, Expo Router), `packages/shared`, `packages/design-tokens`, `supabase/`.
- TypeScript strict everywhere, ESLint, Prettier, `.env.example` (names only), `.gitignore` for secrets, gitleaks config, GitHub Actions CI pipeline (6 jobs).

**Database (8 migrations)**
- Tables: `profiles`, `households`, `household_members`, `pets` (core fields), `pet_permissions`, `sitter_access`, `audit_logs`, `plan_definitions`, `subscriptions`, `subscription_entitlements`, `billing_events`, `support_requests`, `account_deletion_requests`, `app_admins`.
- Row Level Security on every table, default deny. Permission functions: household member/role/owner checks, per-pet permission check with sitter time windows.
- Database-enforced rules: Free-plan pet limit, one owner per household, pets can't move between households, email must be verified to create a household, automatic audit entries for pets/permissions/sitter access, secrets blocked from audit details, account purge function (server-only).
- 6 private storage buckets with **no** direct client access (files will only ever be served through short-lived signed links).
- Branded email templates (verify email, reset password, email change, codes).

**Shared code**
- One set of validation rules (sign-up, sign-in, profile, household, deletion, support…) used by web, mobile and API.
- Central plan configuration (Free / Plus / Family). A test guarantees the database copy matches exactly.
- Role templates and permission helpers, safety/disclaimer wording, time-zone helpers, password-strength hint.
- Design tokens (colors light/dark, type scale, spacing, radius, shadows) with an automated WCAG contrast test.

**Website**
- Public: landing page, pricing, privacy policy (draft, labeled), terms (draft, labeled), contact support. SEO metadata, sitemap, robots, security headers (CSP, no framing, nosniff, HSTS in production).
- Accounts: sign up (18+ and terms checkboxes), check-email page with resend, sign in, forgot password, reset password, email-link handler, Google/Apple sign-in callback (buttons appear only once configured).
- Signed-in: household setup ("welcome"), dashboard with guided onboarding (skippable, resumable, honest "Coming in the next update" labels), settings for profile, household, sign-in & security (change password, change email, sign out everywhere — each with "confirm it's you"), privacy choices (including AI document-reading consent), plan view, help & support, delete account (typed DELETE, re-auth, 7-day grace with "Keep my account").
- API `/api/v1`: health, plans, me, privacy, onboarding, email, password, deletion, households (create/rename), support, and all auth endpoints. Consistent plain-English errors, request IDs, CSRF protection, body-size limits, rate limits, audit logging.

**iPhone & Android app**
- Sign in, sign up, forgot password, check email, Apple sign-in (native) and Google sign-in (when configured).
- Session stored encrypted (key in Keychain/Keystore).
- Household setup, Home with onboarding, Settings: profile, sign-in & security (change password with Supabase's emailed code when needed, sign out everywhere), privacy, plan, help & support, delete account (with confirm-it's-you).
- App name, icons, splash screen, bundle IDs `com.pawpilot.app`, EAS build profiles.

## 2. What works (verified here)
- All migrations apply cleanly; every security rule tested below holds.
- The website builds for production and its public pages, forms, validation, redirects, security headers and support form work end to end (with a real database).
- The API's account, household, profile, privacy, onboarding, deletion and support logic works against a real Postgres with RLS.
- The iPhone and Android JavaScript bundles compile.

## 3. What was tested

| Suite | Count | What it proves |
|---|---|---|
| Database security (pgTAP) | 69 | Signed-out visitors see nothing; households can't read, edit, delete or add to each other's data by changing IDs; view-only members can't edit or upgrade themselves; only owners rename/delete; sitters see only assigned pets and only inside their window (expired, not-yet-started and revoked sitters see nothing); clients can't change subscriptions or write audit logs; Free pet limit enforced; expired paid plans fall back to Free without deleting pets; purge removes only the right household |
| Shared logic (unit) | 19 | Validation messages, plan rules, permissions, time zones, errors, plan seed = config |
| Design tokens (unit) | 28 | Every text/background pair meets WCAG AA in light and dark mode |
| API integration | 22 | Auth required, verified-email rule, one household per owner, field errors, IDOR returns 404, audit entries, profile edits can't change email, ZIP validation, privacy/onboarding, deletion needs re-auth (and expires after 10 min), schedule + cancel deletion, support form incl. bot trap and rate limit, CSRF block, bad JSON / oversized body, plan-limit error mapping, health endpoint leaks nothing |
| Website end-to-end (Playwright) | 50 (25 desktop + 25 phone-size) | 8 public pages load with no serious accessibility violations and no sideways scrolling; sign-up shows clear errors; unconfigured sign-in says so; signed-out visitors bounced from app pages; API refuses signed-out and cross-site requests; support message saved end to end |
| Mobile | compile check | iOS + Android bundles build; TypeScript passes |
| Client bundle secret scan | — | No secret variable names in website or app bundles |

## 4. Test results
**All 188 automated tests pass** (69 + 19 + 28 + 22 + 50). Two real bugs were found by tests and fixed: the brand colors were slightly below accessible contrast, and the support form failed for signed-out visitors when sign-in wasn't configured.

## 5. What remains incomplete (honestly)
- **Live sign-up / verify / sign-in / reset / Google / Apple have not been run against a real Supabase project** — none exists yet, and this workspace can't run the full Supabase stack. The code paths are built; validation and error paths are tested. Needs your Supabase dev project (see §7).
- **Mobile app not yet run on a device or simulator** (needs your phone with a development build, or Expo account).
- **Error monitoring (Sentry) not added** — needs an account; moved to Phase 2.
- **Daily purge job** for deleted accounts (the database function exists and is tested; the scheduler that calls it comes with background jobs in Phase 3).
- Two-factor authentication (Phase 10), profile photos (Phase 2 with uploads), device list (Supabase doesn't expose one; "sign out everywhere" is available).
- CI pipeline written but not yet run on GitHub (no repository connected).

## 6. Known bugs
None known. Limitations above are unbuilt items, not defects.

## 7. Accounts / credentials needed from you (in this order)

1. **GitHub** (free) — create a private repository named `pawpilot` and connect GitHub to Claude, so I can push the code and CI runs. Steps: `SERVICES_AND_COSTS.md` §4 step 1.
2. **Supabase** (free) — project `pawpilot-dev`, region East US. Steps: §4 step 2. Then, in the Supabase dashboard (I'll walk you through live):
   - **Authentication → Sign In / Providers → Email:** turn on "Confirm email"; set minimum password length 10; turn on "Secure password change" and leaked-password protection if offered on your plan.
   - **Authentication → URL Configuration:** Site URL `http://localhost:3000`; add redirect URLs `http://localhost:3000/auth/callback`, `http://localhost:3000/auth/confirm`, `pawpilot://auth/callback`.
   - **Authentication → Emails → Templates:** paste the 5 templates from `supabase/templates/` (I'll give you each one).
   - **Apply the database:** easiest is to link this chat to your computer (open it in the Claude desktop app → "Link to this computer"); I then run the migration tool on your machine and *you* type the database password into your own terminal. Alternative: paste the 8 files from `supabase/migrations/` into **SQL Editor** in order.
   - Keys go into a file on **your** computer (`apps/web/.env.local`), never into chat: Project URL, publishable key, secret key, and the **Transaction pooler** connection string (Connect button → "Transaction pooler").
3. **Expo** (free) — for running the app on your phone.
4. Optional now, needed later: Upstash (rate limits across servers), Sentry, Google OAuth client, Apple Developer ($99/yr).

## 8. Expected cost
**$0 so far and $0 for Phase 2** if you use the free tiers above. Nothing has been purchased or deployed publicly.

## 9. Next milestone — Phase 2: Pet management
Pet profiles (all fields, photo upload with location data stripped), vets/contacts, archive/delete, weight history, per-pet dashboard, real dashboard cards, My Pets navigation on web and the Pets tab on mobile, Sentry. Before that, ideally: connect GitHub + Supabase so Phase 1 sign-in flows can be verified live.
