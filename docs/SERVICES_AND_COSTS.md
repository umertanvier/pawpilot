# PawPilot — External Services, Accounts, Credentials & Costs

> **Status:** Phase 0 · **Date:** 2026-11-12 · Prices researched 2026-11-12 from provider pages and recent third-party summaries; **re-verify on each provider's pricing page before you sign up** — prices change.
> Rule: **you never paste secret keys into chat.** You enter them into provider dashboards, Vercel/Supabase/EAS settings, or a local `.env.local` file on your computer. I'll guide each step when we get there.

---

## 1. Every account, service, API and credential PawPilot will need

| # | Service | What it's for | When needed | Who creates | Credentials it produces (where they go) |
|---|---|---|---|---|---|
| 1 | **GitHub** | Stores the code, runs automated tests (Actions) | Phase 1 | You (free) | none secret; connect GitHub in Claude settings so I can push code |
| 2 | **Supabase** (2 projects: dev, prod) | Database, login, file storage, background jobs | Phase 1 (dev), Phase 11 (prod) | You | Project URL + publishable/anon key (safe in apps); **secret/service-role key** (server only: Vercel + Supabase function secrets); DB password (keep in password manager) |
| 3 | **Expo / EAS** | Build iOS & Android apps, over-the-air updates | Phase 1 | You (free) | EAS access token (GitHub Actions secret only) |
| 4 | **Vercel** | Hosts the website + API | Phase 1 (Hobby for dev previews) / Phase 11 (Pro for commercial production) | You | Env vars entered in Vercel dashboard |
| 5 | **OpenAI API** | Document extraction, assistant, bill explanations, natural-language search, embeddings | Phase 3 | You | `OPENAI_API_KEY` (server only) — **set a hard monthly budget** |
| 6 | **Resend** (email) + a **domain** | Verification, invites, reminders, alerts emails | Phase 4 (test mode earlier) | You | `RESEND_API_KEY` (server only); DNS records at domain registrar |
| 7 | **Upstash Redis** | Rate limiting | Phase 1 | You (free tier) | REST URL + token (server only) |
| 8 | **Sentry** | Crash/error reports | Phase 1 | You (free developer tier) | DSN (safe in apps); auth token for source maps (CI secret) |
| 9 | **Apple Developer Program** | iPhone builds on devices, push (APNs), Sign in with Apple, TestFlight, App Store | Phase 4 (push/Apple sign-in on device), Phase 8 (purchases) | You | Managed by EAS (APNs key, certificates) — stored in EAS |
| 10 | **Google Play Console** | Android distribution & billing | Phase 8–9 | You | Service account JSON for EAS Submit & RevenueCat (stored in EAS / RevenueCat) |
| 11 | **Firebase project** (free) | Android push delivery (FCM) via Expo | Phase 4 | You | FCM v1 service account (uploaded to EAS) |
| 12 | **Google Cloud OAuth client** | "Sign in with Google" | Phase 1 (optional) | You | Client ID/secret → Supabase Auth settings |
| 13 | **RevenueCat** | Subscription management across iOS/Android/web | Phase 8 | You | Public SDK keys (safe in apps); secret API key + webhook auth header (server only) |
| 14 | **Web billing provider** — Paddle **or** Stripe (decision D-006) | Website subscriptions | Phase 8 | You (business verification) | API keys + webhook secret (server only) |
| 15 | **Domain registrar** (e.g., Cloudflare Registrar, Namecheap) | pawpilot domain, email sending, universal links | Phase 4–11 | You | DNS access |
| 16 | **ZIP code reference data** | ZIP → state/city/coordinates for the Assistance Finder | Phase 6 | Me (public dataset, e.g., US Census ZCTA / GeoNames under its license) | none |
| 17 | *(optional)* **Google Maps Platform – Places API** | Find nearby low-cost clinics if D-010 option (b) chosen — **not used**: Phase 6 shipped option (a) (curated directory, free). Only add with your approval | Phase 6 | You | API key restricted to server |
| 18 | *(optional, Phase 10)* malware scanning (ClamAV host or API) | Scan uploads | Phase 10 | You | server-only |
| 19 | Password manager (e.g., Bitwarden, 1Password) | Keep all your logins/keys safe | Now | You | — |
| 20 | Lawyer / accountant (professional services) | Privacy policy, terms, trademark, tax setup | Before Phase 11 | You | — |

---

## 2. Features that need a **real external integration** (not AI simulation)

| Feature | Real integration required | Notes |
|---|---|---|
| Login with Google / Apple | Google OAuth, Apple Sign in | Can't be faked |
| Email verification, invites, email notifications | Email provider (Resend) + domain DNS | |
| Push notifications | Expo Push → APNs (Apple) / FCM (Google) | Needs Apple Developer account + Firebase |
| Delivery status in adherence history | Expo push receipts | "Delivered to device" only where receipts provide it |
| Subscriptions (mobile) | App Store / Google Play billing via RevenueCat | Store rules apply |
| Subscriptions (web) | Paddle or Stripe (via RevenueCat Web Billing or direct) | Depends on business country |
| AI extraction, assistant, bill explanation, NL search | OpenAI API | Real calls; tests use recorded real responses |
| Financial Assistance Finder | Curated database (human-verified sources) + ZIP reference data; optional Google Places | AI must not invent results |
| Calendar integration | ICS feed (standard) | Two-way Google/Outlook sync not in v1 |
| PDF generation / claim packs | Libraries (no external service) | |
| Insurance claim submission | **None in v1** — owner submits manually | Never claimed as automatic |
| Vet clinic records import / booking | **None in v1** | Out of scope; would need clinic software partnerships |
| Lost pet "tracking" | **None** — information pack only | No GPS |
| Deep links / universal links | Apple associated domains + Android assetlinks on our domain | Needs domain |
| Error monitoring | Sentry | |
| Malware scanning | ClamAV or scanning API | Phase 10 decision |

---

## 3. Costs

### 3.1 One-time / yearly
| Item | Cost | When |
|---|---|---|
| Apple Developer Program | **$99 / year** | Phase 4 (can delay until then) |
| Google Play developer registration | **$25 one-time** | Phase 8–9 |
| Domain | ~$10–20 / year | Phase 4–11 |
| Legal review (privacy policy, terms), trademark search | Varies widely (estimate a few hundred to a few thousand USD) | Before launch |
| Optional penetration test | Varies (often $2k+) | After revenue |

### 3.2 Monthly — during development (target: almost free)
| Service | Plan | Approx. cost |
|---|---|---|
| Supabase dev | Free (500 MB DB, 1 GB storage, 50k MAU; **pauses after 1 week inactive**, no backups) | $0 |
| Vercel | Hobby (non-commercial use only — fine for private development previews) | $0 |
| Expo / EAS | Free (limited low-priority builds per month) | $0 (Starter $19/mo only if we need faster/more builds) |
| OpenAI | Pay as you go, **hard cap** | ~$2–10/month during development |
| GitHub, Sentry, Upstash, Resend, Firebase | Free tiers | $0 |
| **Total** | | **≈ $0–10/month** (+ Apple $99/yr once we reach Phase 4) |

### 3.3 Monthly — at launch (small user base)
| Service | Plan | Approx. cost |
|---|---|---|
| Supabase prod | Pro: $25/mo (8 GB DB, 100 GB storage, 100k MAU, daily backups 7 days; $10 compute credit included) + usage overages | $25+ |
| Supabase dev | stays Free (or $10/mo as an additional Pro project if we need no-pause) | $0–10 |
| Vercel | Pro (required for commercial use) | $20 per member |
| OpenAI | usage-based (see 3.4) | scales with users |
| Resend | Free tier initially; paid tier when volume grows | $0–20 |
| Sentry / Upstash | Free tiers initially | $0 |
| RevenueCat | Free up to $2,500 monthly tracked revenue, then 1% of revenue (verify current terms) | $0 at start |
| Store fees | App Store: 15% (Small Business Program, verify enrollment) · Google Play US subscriptions: 15% via Play Billing (10% service + 5% billing, from mid-2026 per Epic settlement reporting — verify) | % of revenue |
| Web billing | Paddle: % + fixed fee per transaction (merchant of record, includes tax handling) / Stripe ≈ 2.9% + $0.30 + tax tooling | % of revenue |
| **Fixed total** | | **≈ $45–75/month** before AI & revenue-share fees |

### 3.4 AI cost estimates (rough — to be measured once a real key is connected)
Current OpenAI list prices (Nov 2026, standard tier, per 1M tokens) include e.g. a small model at $0.10 input / $0.50 output and mid-tier models at $1–2 input / $5–10 output; batch is ~50% cheaper. Model names change frequently — we'll keep them configurable.

| Action | Est. tokens | Est. cost (mid-tier) | Est. cost (small model) |
|---|---|---|---|
| Extract a 2-page invoice | ~5k in / 1k out | ~$0.01 | ~$0.001 |
| Assistant question (with evidence) | ~8k in / 0.5k out | ~$0.01 | ~$0.001 |
| Bill explanation | ~4k in / 1.5k out | ~$0.01 | ~$0.001 |
| Embeddings for a document | ~5k tokens | <$0.001 | — |

**Worst-case Plus user** hitting quotas (30 extractions + 150 messages) ≈ **$1.80/month at mid-tier prices** vs ≈ $2.12 net revenue from $2.50 → too thin. **Mitigations already in the design:** cheap model first with escalation only when validation fails, quotas configurable, caching of evidence, typical users far below quota. We'll measure real costs in Phase 3 and tune quotas before Phase 8. This is a key reason to reconsider $2.50 (D-007).

### 3.5 Ways to keep costs low during development
1. Use Supabase Free + local Supabase (Docker) for most work.
2. Run AI tests on **recorded** real responses; live AI runs only on demand.
3. Set **OpenAI hard budget** ($10/month suggested) and per-project keys.
4. Delay Apple Developer ($99) until Phase 4; test early on Android emulator/Expo Go and web.
5. Delay Google Play ($25) until Phase 8–9.
6. Use Vercel Hobby for private previews; upgrade to Pro only for public production.
7. Use EAS free builds; build locally when queue is slow.
8. Use free tiers of Resend, Sentry, Upstash, Firebase until real usage.
9. No paid scanning/pen-testing until post-launch revenue (risk accepted & documented).
10. I will **ask before** any step that can incur a charge.

---

## 4. Phase 1 setup guide (what you'll do first — after approving the plan)

> You'll need: a computer with a web browser, your email, and a password manager. About 30–45 minutes. I'll walk you through live; screens may look slightly different than described.

### Step 1 — GitHub (where the code is stored)
1. Go to **github.com** → click **Sign up** → enter email, create a strong password (save it in your password manager), choose a username → verify your email.
2. Turn on two-factor authentication: click your avatar (top right) → **Settings** → **Password and authentication** → **Enable two-factor authentication** → use an authenticator app. *Avoid* SMS if you can.
3. Create the repository: click **+** (top right) → **New repository** → name `pawpilot` → choose **Private** (important: *not* Public) → leave "Add a README" unchecked → **Create repository**.
4. **You should see** an empty repository page with setup instructions. That's success.
5. In the Claude app: Settings → Connectors (or GitHub integration) → connect GitHub and allow access to the `pawpilot` repository, so I can push the code there.
**Common errors:** "Name already exists" → you already have a repo with that name; use it or pick `pawpilot-app`.

### Step 2 — Supabase (database, login, storage) — development project
1. Go to **supabase.com** → **Start your project** → sign up with GitHub (easiest) → authorize.
2. Create an **organization**: name "PawPilot", type "Personal", plan **Free**.
3. **New project** → name `pawpilot-dev` → **Database password**: click *Generate a password*, copy it into your password manager → **Region**: choose **East US (North Virginia)** (closest to US users) → plan Free → **Create new project**. Wait ~2 minutes.
4. **You should see** the project dashboard with "Project Status: Healthy".
5. Do **not** copy any keys into chat. When we connect the app, I'll tell you exactly which page holds which key and where to paste it (your local `.env.local` file or Vercel).
**Avoid:** choosing Pro/paid add-ons now; enabling "Data API" changes we haven't discussed.
**Note:** free projects pause after a week without activity — just click "Restore" if that happens.

### Step 3 — Expo (mobile app builds)
1. Go to **expo.dev** → **Sign up** → verify email.
2. On your phone, install **Expo Go** from the App Store / Google Play (for early previews). Later we'll install a "development build" instead.
3. **You should see** an empty Expo dashboard.

### Step 4 — OpenAI (AI document reading + assistant) — needed to switch on Phase 3's AI
Do this only after you're happy with the budget. Nothing in PawPilot calls OpenAI until a key is added.

1. Go to **platform.openai.com** and sign up (or sign in). Use your business email.
2. Billing: open **Settings → Billing**, add a payment method, and buy a small amount of prepaid credit (for example **$10**). Turn **auto-recharge off**.
3. Create a project: top-left project menu → **Create project** → name it `pawpilot-dev`.
4. **Hard spending limit for the project** (important): **Settings → (Project) Limits → Spend → Edit spend limit** → enter **10** → turn on **Enforce a hard limit** → **Save**. Once reached, OpenAI refuses further requests; PawPilot then simply waits and tells users their documents will be read later.
5. Also set an organization limit: **Settings → Organization → Limits → Spend → Edit spend limit** → **10** → **Enforce a hard limit** → **Save**.
6. Create the key: in the `pawpilot-dev` project → **API keys → Create new secret key** → name `pawpilot-dev-server` → permissions **All** (or *Restricted* with **Responses** and **Embeddings** write) → copy it.
7. **Do not paste the key into this chat.** Put it in the file `apps/web/.env.local` on your own computer as `OPENAI_API_KEY=…` (I'll walk you through it, or I set it up on your computer while you type the key yourself). On Vercel later, it goes into **Project → Settings → Environment Variables**.
8. PawPilot's own guards on top: `AI_DAILY_SPEND_LIMIT_USD=5` and `AI_MONTHLY_SPEND_LIMIT_USD=10` (already the defaults).

### Step 5 — Background-work scheduler (at deployment, Phase 11; optional before)
Work normally starts right after each upload. A once-a-minute "safety net" call makes sure nothing is ever stuck:
- Make a long random secret and save it as `CRON_SECRET` (server environment only).
- In Supabase: **Database → Extensions** → enable `pg_cron` and `pg_net`, then create a cron job (I'll give the exact clicks at deployment time, as Supabase's menus change): every minute, HTTP POST to `https://<your-site>/api/internal/jobs` with header `Authorization: Bearer <CRON_SECRET>`. (Vercel Cron also works, but per-minute schedules need a paid Vercel plan.)
- Free on Supabase's free tier.

### Step 6 — Phone notifications (needed to receive reminders on a real phone)
Nothing here is needed for the website or for in-app notifications. Do these when you want to test on your own phone. **Costs: Apple Developer $99/year (only for iPhone); everything else is free.** I won't start any of it without your OK.

**6a. Expo project (free) — required for both iPhone and Android**
1. Sign in at **expo.dev** → **Projects → Create a project** → name `pawpilot` → **Create**.
2. On the project page, copy the **Project ID** (a long code with dashes). It is not a secret.
3. Give me the Project ID (it's safe to paste) — I add it to the app's settings (`extra.eas.projectId`). After that the app can ask for notification permission and register the phone.

**6b. Android (free) — Firebase**
1. Go to **console.firebase.google.com** → **Add project** → name `pawpilot` → turn Google Analytics **off** → **Create project**.
2. **Project settings (gear icon) → Service accounts → Generate new private key** → a file downloads. **Do not send it to me or paste it anywhere.**
3. In **expo.dev → your project → Credentials → Android → FCM V1 service account key → Upload** that file.
4. Back in Firebase: **Project settings → General → Your apps → Add app → Android** → package name `com.pawpilot.app` → **Register** → download `google-services.json` (this one is not secret) and give it to me to place in the app.

**6c. iPhone ($99/year) — Apple Developer**
1. **developer.apple.com/programs → Enroll** with your Apple ID (approval can take 1–2 days).
2. When we make the first iPhone build, Expo asks you to sign in to Apple in your own terminal and then creates the push key itself. You type your Apple password yourself; I never see it.

**6d. The every-minute scheduler** — reminders are sent by the same once-a-minute call as Step 5. Until it's set up on a real server, reminders appear only when that call runs (the tests trigger it by hand).

### Step 7 — Email reminders (optional; free to start)
1. Go to **resend.com** → **Sign up**.
2. **Domains → Add domain** → enter a domain you own (for example `mail.yourdomain.com`) → Resend shows 3 DNS records → add them at your domain registrar (**DNS settings → Add record**, copy each Type/Name/Value) → back in Resend press **Verify**. You should see **Verified** within minutes to a few hours. (No domain yet? Skip email for now; nothing breaks.)
3. **API Keys → Create API key** → name `pawpilot-server` → permission **Sending access** → copy it. **Do not paste it into this chat.** It goes into `RESEND_API_KEY` in `apps/web/.env.local` (and later the hosting settings), with `EMAIL_FROM="PawPilot <reminders@mail.yourdomain.com>"`.
4. Free tier: 3,000 emails/month, 100/day — plenty for testing.
5. Phase 5 also sends **invitation emails** through the same key. Without it, invitations still work: the website and app show the link for you to send yourself.

---

## 5. Environment variables (names only — values never committed)
```
# Web / server
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=     # publishable key, safe in browser
SUPABASE_SECRET_KEY=                      # SECRET — server only
DATABASE_URL=                             # SECRET — Supabase transaction pooler connection string (D-025)
OPENAI_API_KEY=                           # SECRET
OPENAI_BASE_URL=                           # leave empty (tests only)
AI_MODEL_EXTRACT= / AI_MODEL_EXTRACT_STRONG= / AI_MODEL_ASSISTANT= / AI_MODEL_EMBEDDING=
AI_DAILY_SPEND_LIMIT_USD= / AI_MONTHLY_SPEND_LIMIT_USD=
CRON_SECRET=                               # SECRET
RESEND_API_KEY=                           # SECRET (email reminders; optional)
RESEND_BASE_URL=                          # leave empty (tests only)
EXPO_ACCESS_TOKEN=                        # SECRET (optional; only with Expo "enhanced push security")
EXPO_PUSH_URL=                            # leave empty (tests only)
EMAIL_FROM=
UPSTASH_REDIS_REST_URL= / UPSTASH_REDIS_REST_TOKEN=   # SECRET
REVENUECAT_SECRET_API_KEY= / REVENUECAT_WEBHOOK_AUTH= # SECRET
PADDLE_API_KEY= / PADDLE_WEBHOOK_SECRET=  # or STRIPE_* (D-006) — SECRET
SENTRY_DSN= / SENTRY_AUTH_TOKEN=
APP_BASE_URL=
# Mobile (Expo public vars — safe in app)
EXPO_PUBLIC_SUPABASE_URL= / EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
EXPO_PUBLIC_API_BASE_URL=
EXPO_PUBLIC_REVENUECAT_IOS_KEY= / EXPO_PUBLIC_REVENUECAT_ANDROID_KEY=
EXPO_PUBLIC_SENTRY_DSN=
```
