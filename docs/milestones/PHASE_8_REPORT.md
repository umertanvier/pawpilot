# Phase 8 — Subscriptions · Milestone report

**Date:** 2026-12-03

**Status:** the subscription system is built and tested in code: the App Store, Google Play and website checkout (Paddle) all go through RevenueCat, and the server keeps each household's plan in step. **No real purchase has been made**, because that needs your Apple, Google, RevenueCat and Paddle accounts. `docs/BILLING_SETUP.md` walks you through them click by click.

**Your answers, and what I assumed:**
- **Web payments (D-006):** with a Canadian bank account and work permit, the best fit is **Paddle**. Paddle sells on your behalf, handles US and Canadian sales tax, accepts Canadian sellers and works with RevenueCat. Stripe would also accept you as a Canadian sole proprietor, but then *you* would be responsible for US sales tax. An accountant should confirm your own income tax and GST/HST registration.
- **Prices (D-007, not answered, so assumed):** Plus **$2.99/month or $24.99/year**, Family **$5.99/month or $49.99/year**, with a **7-day free trial**. You set the real prices in the stores and Paddle; no code change is needed to change them.

New decisions are logged as D-091 to D-098. All can be reversed.

---

## 1. What was implemented

### Phase 7 leftovers (done first)
- **Vet Visit Prep on the phone:** you can now remove and restore single lines.
- **Links that open the app while it's starting** now land on the right screen instead of Home. This also covers links tapped while signed out.

### Database (1 new migration, 19 in total)
- Subscriptions now remember the management link, payment-problem date, environment (test or live) and entitlements.
- **Read-only after a downgrade:** once a plan no longer includes a feature, people can't change that feature's data (expenses, forecasts, vet estimates and cost plans, insurance, claims, Vet Visit Prep). They can still view, export and delete it. The database enforces this. Its own clean-up, such as clearing the link when a document is deleted, and server jobs are not blocked.
- Proposed prices updated (a test keeps code and database in sync).

### Server
- **RevenueCat webhook** (`/api/v1/webhooks/revenuecat`):
  - Checked with a shared password (constant-time compare).
  - Each event is processed **once**.
  - Test purchases are ignored in production.
  - Unknown customers and test events are ignored.
  - Late, out-of-order events can't undo newer ones.
  - **Transfers** move a plan between households.
  - With the RevenueCat secret key set, the server **re-reads the customer from RevenueCat** for every event instead of trusting the event alone.
- **Plan lifecycle:** free trial, active, cancelled ("you keep it until…"), **payment problem with grace period** (plan kept until the store gives up), expired (back to Free), refunded.
- **"Check again" / restore:** the owner can ask the server to re-check with RevenueCat right after buying.
- **Plan API:** status in plain words, where it was bought and where to manage it, usage against limits (pets, members, storage, AI reads, assistant questions), and what is now read-only.
- **Owner notifications:** welcome, won't renew, payment problem (sent even in quiet hours), plan ended. On the phone, tapping one opens the Plan screen.
- Every plan change goes into the household's activity history.

### Website
- **Settings → Plan:**
  - Your plan, in a sentence.
  - "Change or cancel" (App Store or Google Play subscriptions page, or the Paddle portal).
  - "Check again".
  - Usage bars with an "above this plan's limit" note.
  - "Kept for you, read-only" notice.
  - "If a paid plan ends" explanation.
- **Checkout:** monthly/yearly toggle; prices and trials come straight from Paddle via RevenueCat. Auto-renew terms and Terms/Privacy links are shown. The checkout is switched on by **one setting**; until then the page says "Subscribe in the PawPilot app".
- **Payment-problem banner** for the owner on every page.
- The pricing page shows yearly prices and the trial.

### Phone app
- **Plan screen with in-app purchases** (RevenueCat SDK `react-native-purchases` 11.0.3):
  - The store's real prices and trial.
  - Buy, switch between Plus and Family (Apple handles this itself; on Android the old subscription is replaced).
  - **Restore purchases**, and **Change or cancel** (opens the store's subscription settings).
  - Auto-renew terms, Terms and Privacy links, usage and read-only notice.
- **Payment-problem notice** on Home for the owner.
- Without store keys (and in the browser build), the screen explains that purchases aren't available in that version.

### Setup guide
`docs/BILLING_SETUP.md` covers:
- RevenueCat, App Store Connect, Google Play and Paddle, step by step.
- The webhook password and where each key goes (Vercel, EAS; **never the chat**).
- How to test with sandbox testers and Paddle's test card.
- Current fees for each service.

## 2. What works (verified here)
- **Website:**
  - On Free, the Plan page shows usage bars and "Subscribe in the PawPilot app".
  - A simulated App Store purchase makes it "Your plan: Plus — Renews on … through the App Store", with a link to the App Store's subscriptions page.
  - An expense is added.
  - A payment-problem event shows the banner on the dashboard; "Fix it" leads to "Update payment method in the App Store".
  - An expiry brings back Free; the expense is listed as "Kept for you, read-only" and the banner disappears.
  - No serious accessibility issues.
- **API:**
  - The full trial → renewal → cancel → payment problem → expiry path, each event once, with the right notifications and history.
  - Wrong password is refused (401); not set up gives 503.
  - Sandbox events are ignored in production.
  - Transfers between households.
  - "Check again" with a stubbed RevenueCat; RevenueCat being down leaves the plan untouched.
  - A family member sees the plan but can't sync it.
  - Over-limit usage is flagged after a downgrade, and adding a 4th pet is refused.
- **Database:**
  - Members can't change subscriptions or entitlements or read billing events.
  - The grace period keeps Plus until it ends.
  - Expired Plus data can be read and deleted but not changed or added to.
  - Deleting a linked document still works; server jobs aren't blocked.
- **Phone (browser build at phone size):** the Plan screen opens, shows "Your plan: Plus" and usage, and explains that purchases are app-only. Opening a deep screen by full reload lands on that screen. Both iOS and Android bundles build with the purchases library.

## 3. What was tested
- **T-SUB-01 to 09:**
  - Covered with simulated store events and a stubbed RevenueCat: Free plan, upgrade, downgrade, cancellation, expiration, restore/sync, failed payment, usage limit, server-side entitlement validation.
  - The buy and restore buttons themselves need real store sandboxes.
- **Unit tests:** plan from entitlements; reading a RevenueCat customer (trial, cancelled, Paddle, annual, grace period); following events; plain-words summaries; deep links.

## 4. Test results
| Suite | Result |
|---|---|
| Shared unit tests | 129 passed |
| Website API integration tests (6 new for Phase 8) | 136 passed |
| Phone app unit tests | 8 passed |
| Database security tests (pgTAP) | 298 passed (14 new) |
| Website end-to-end (desktop + phone size, incl. the new Plan journey) | 86 passed, 0 failed |
| Phone app screens in a phone-size browser (incl. Plan screen, deep-link reload, offline card) | 2 passed |
| iOS and Android bundles | both built (9.8 MB / 10 MB) |
| TypeScript, lint, formatting | clean |

## 5. What remains incomplete (honestly)
- **No real purchase, restore or cancellation was made.** That needs your accounts and sandbox testers (`BILLING_SETUP.md` §8). The App Store/Google Play purchase sheets and the Paddle checkout window have not been seen working.
- **Purchases need a development or store build** of the phone app; Expo Go can't do them.
- **Website checkout is off** until you add the RevenueCat Web key (after Paddle approves your account and domain).
- **Switching between Plus and Family on the website** happens in Paddle's portal or by contacting support; the phone app switches directly.
- Apple's **US external-payment-link rules** were still being decided in court in the latest report I found (December 2025: links allowed, fee not yet set). The app doesn't link to the website checkout, so this doesn't affect it today.
- Prices are an assumption until you confirm them.

## 6. Known bugs
None known at hand-over.

## 7. Accounts / credentials needed from you
| For | What | Cost | Steps |
|---|---|---|---|
| Purchases anywhere | RevenueCat account | Free under $2,500/month revenue, then 1% | BILLING_SETUP §1 |
| iPhone | Apple Developer Program + Paid Apps agreement, tax and banking; Small Business Program | $99/year; Apple keeps 15% | §3 (Phase 9 timing) |
| Android | Google Play developer account + payments profile | $25 once; Google keeps 15% | §4 |
| Website | Paddle account (sandbox first, then production approval) | 5% + $0.50 per payment | §5 |
| Your taxes | A short consult with a Canadian accountant (sole proprietor, merchant-of-record sales) | Varies | — |

Keys go into Vercel and EAS as described in §7, never into this chat. I haven't created or paid for anything.

## 8. Expected cost
- Development right now: **$0**. Nothing paid was used; the RevenueCat libraries are free.
- When you launch: Apple $99/year and Google $25 once (your approval needed). Per sale: the store's or Paddle's cut, plus RevenueCat's 1% only once revenue passes $2,500 a month.

## 9. Next milestone — Phase 9: mobile polish and store readiness
- Run the app on real iPhones and Android phones (purchases in sandbox, push notifications, camera and document scanning, share sheet, offline emergency card, date pickers).
- App icons, splash, store screenshots, privacy "nutrition labels" and the data-safety form.
- EAS builds and TestFlight / internal testing.
- Accessibility on devices (VoiceOver, TalkBack, large text).

**Phase 9 needs** the Apple Developer ($99/year) and Google Play ($25) accounts and a phone of each kind for testing. I'll send guides first and won't pay for anything without your approval.
