# Subscriptions — setup guide (Phase 8)

Everything in the code is ready; selling needs **your** accounts. Do these in order. Menu names can
move slightly — if a step doesn't match what you see, tell me what's on screen and I'll adjust.

**Never paste a secret key into the chat.** Keys go only into Vercel (website), EAS (phone app) or
your local `.env.local` file, as described below.

## How it fits together

```
iPhone app ──App Store──┐
Android app ─Google Play┼──► RevenueCat ──webhook──► PawPilot server ──► the household's plan
Website ─────Paddle─────┘        ▲
                                 └── server double-checks with the RevenueCat secret key
```

- Apple, Google and Paddle each **sell on your behalf** (they're the "merchant of record"): they charge the customer, add and pay sales tax/VAT, handle refunds, and pay you what's left.
- RevenueCat keeps one record per household across all three. A plan bought on an iPhone works on Android and the website, for everyone in the household.
- Prices live in the stores, not in the code. The proposal (D-007, assumed): **Plus $2.99/month or $24.99/year, Family $5.99/month or $49.99/year, 7-day free trial.**

## What each one costs (checked 2026-12-03)

| Service | Cost |
|---|---|
| RevenueCat | Free while revenue is under $2,500 a month; then 1% of all tracked revenue ([pricing](https://www.revenuecat.com/pricing)) |
| Apple App Store | $99/year developer fee; 15% of each subscription with the Small Business Program (enroll — step 3.2), otherwise 30% in the first year |
| Google Play | $25 once; 15% of subscriptions from day one |
| Paddle (website) | 5% + $0.50 per payment, includes sales tax handling; no monthly fee ([pricing](https://www.paddle.com/pricing)) |

Nothing here is bought by me. The Apple and Google fees are yours to pay when you're ready (Phase 9).

## About you selling from Canada (D-006)

With a Canadian bank account and work permit you can sell as a **sole proprietor**. Apple, Google
and Paddle all pay out to Canadian bank accounts and handle the customer-side taxes for their sales.
**Your own income tax, and whether you must register for GST/HST, are for an accountant to confirm** —
mention that your sales go through merchants of record (Apple, Google, Paddle). Stripe also accepts
Canadian sole proprietors, but then *you* would be the seller and responsible for US sales tax, which
is why Paddle is recommended.

---

## 1. RevenueCat (free) — 15 minutes

1. Go to **app.revenuecat.com** → **Sign up** (use the email you'll keep for the business).
2. **Create project** → name it `PawPilot`.
3. **Product catalog → Entitlements → + New**: identifier `plus`, description "Plus". Again for `family`.
   *(These two names must be exactly `plus` and `family` — the code looks for them.)*
4. Keep this tab open; you'll add apps in steps 3–5.

## 2. Generate the webhook password (on your computer)

1. Open Terminal (Mac) or PowerShell (Windows) and run: `openssl rand -hex 32`
   *(no openssl? any password manager's "generate password" with 40+ characters works)*.
2. Keep it in your password manager as **"PawPilot RevenueCat webhook"**. You'll paste it in two places: RevenueCat (step 6) and Vercel (step 7).

## 3. Apple — App Store Connect (needs the $99 Apple Developer membership, Phase 9)

1. **appstoreconnect.apple.com → Business** → accept the **Paid Apps Agreement**; fill in **Tax** (Canada; W-8BEN for US tax treaty) and **Banking** (your Canadian account).
2. Enroll in the **App Store Small Business Program**: developer.apple.com/app-store/small-business-program → **Enroll** (15% instead of 30%).
3. **Apps → PawPilot → Monetization → Subscriptions → Subscription Groups → +** → name `PawPilot`.
4. In that group, **+ Create** four subscriptions (Reference name / Product ID):
   - `Plus monthly` / `pawpilot_plus_monthly` — 1 month — $2.99
   - `Plus yearly` / `pawpilot_plus_annual` — 1 year — $24.99
   - `Family monthly` / `pawpilot_family_monthly` — 1 month — $5.99
   - `Family yearly` / `pawpilot_family_annual` — 1 year — $49.99
   For each: add a display name and description, and under **Subscription Prices** pick the price (Apple converts other countries). Put Family **above** Plus in the group's level order so switching works as an upgrade.
5. For each, **Introductory Offers → +** → *Free*, **1 week**, all countries.
6. **Users and Access → Integrations → In-App Purchase → Generate key** → download the `.p8` file (you can only download it once) and note the **Key ID** and **Issuer ID**.
7. In RevenueCat: **Apps → + New → App Store** → bundle ID (from `apps/mobile/app.json`), upload the `.p8` and fill in Key ID and Issuer ID. Copy the **App Store Server Notifications URL** RevenueCat shows, then in App Store Connect → **App Information → App Store Server Notifications**, paste it for Production and Sandbox (Version 2).
8. RevenueCat → **Products → Import** (or + New) the four product IDs; attach the Plus ones to entitlement `plus` and the Family ones to `family`.
9. RevenueCat → **API keys** → copy the **iOS public key** (`appl_…`) for step 7.

## 4. Google Play Console (needs the $25 developer account, Phase 9)

1. **play.google.com/console → Settings → Payments profile** → set up with your Canadian bank account.
2. **Your app → Monetize → Products → Subscriptions → Create subscription**: `pawpilot_plus` and `pawpilot_family`. In each, **Add base plan**: `monthly` (auto-renewing, 1 month) and `annual` (1 year), with prices; then **Add offer** → *Free trial, 7 days* on each base plan.
   *(RevenueCat shows them as `pawpilot_plus:monthly` etc.; the app works with either naming.)*
3. Google Cloud credentials for RevenueCat: follow RevenueCat's in-app guide **"Google Play service credentials"** (it walks you through creating a service account and granting it access in Play Console → **Users and permissions**). Upload the JSON key in RevenueCat → **Apps → + New → Play Store**.
4. RevenueCat → that app → **Google developer notifications** → **Connect to Google** (creates the Pub/Sub topic); copy the topic name into Play Console → **Monetization setup → Real-time developer notifications**.
5. Import the products in RevenueCat and attach them to `plus` / `family`.
6. RevenueCat → **API keys** → copy the **Android public key** (`goog_…`) for step 7.

## 5. Paddle — website checkout (free to open)

1. Start in the **sandbox**: **sandbox-login.paddle.com → Sign up**. (Production comes after testing: **login.paddle.com**.)
2. Complete **verification** as an individual/sole proprietor in Canada; add your **payout** bank account.
3. **Catalog → Products → + New product**: `PawPilot Plus`, then add two **prices**: $2.99 monthly and $24.99 yearly, each with a **7-day trial**. Same for `PawPilot Family` ($5.99 / $49.99). *(One product per plan, two prices each.)*
4. **Checkout → Website approval** → add your domain (not needed in sandbox).
5. **Developer tools → Authentication → API keys → + New API key** with **read/write** on products, prices, customers, subscriptions, transactions and **"Customer portal sessions" write** (needed for the "Change or cancel" link). Copy it — it goes **only into RevenueCat**, never into PawPilot.
6. **Turn off Paddle's abandoned-cart emails** (Checkout settings) — their links can't reopen a RevenueCat checkout.
7. In RevenueCat: **Apps → + New → Paddle** (sandbox first) → paste the Paddle API key → **Import products** → attach to `plus` / `family`.
8. RevenueCat → **Product catalog → Offerings → default** → add four packages (`plus_monthly`, `plus_annual`, `family_monthly`, `family_annual`), each pointing at the App Store, Play and Paddle product for that plan and period.
9. RevenueCat → **API keys** → copy the **Paddle (Web) public key** for step 7.

## 6. RevenueCat → PawPilot webhook

1. RevenueCat → **Integrations → Webhooks → + New**.
2. **Webhook URL:** `https://YOUR-DOMAIN/api/v1/webhooks/revenuecat` (for now, your Vercel preview URL).
3. **Authorization header value:** `Bearer ` followed by the password from step 2.
4. **Environment:** Both. *(The server ignores test purchases in production unless `REVENUECAT_ALLOW_SANDBOX=true`.)*
5. **Send test event** → it should answer 200 (`"outcome":"ignored"` — the test customer isn't a household).

## 7. Put the keys where they belong (not in chat)

**Vercel** (Project → Settings → Environment Variables), for Production and Preview:

| Name | Value |
|---|---|
| `REVENUECAT_WEBHOOK_AUTH` | the password from step 2 (without `Bearer `) |
| `REVENUECAT_SECRET_API_KEY` | RevenueCat → API keys → **Secret** key (`sk_…`) — lets the server double-check purchases and power "Check again" |
| `NEXT_PUBLIC_REVENUECAT_WEB_API_KEY` | the Paddle (Web) public key — leave empty to sell only in the apps |

Then **Redeploy**.

**EAS** (phone app), in a terminal in `apps/mobile`:
```
eas env:create --name EXPO_PUBLIC_REVENUECAT_IOS_KEY --value appl_xxx --environment production --visibility plaintext
eas env:create --name EXPO_PUBLIC_REVENUECAT_ANDROID_KEY --value goog_xxx --environment production --visibility plaintext
```
(The public SDK keys are designed to be inside the app; they are not secrets.)

## 8. Test before anyone pays

- **iPhone:** App Store Connect → **Users and Access → Sandbox → Testers → +**. Install a development build (`eas build --profile development`; Expo Go can't make purchases), sign in with the sandbox tester when asked, buy Plus → the Plan screen should say *Free trial … until …* within seconds.
- **Android:** Play Console → **Settings → License testing** → add your Gmail; install an internal-testing build.
- **Website:** with the Paddle sandbox connected, Settings → Plan → *Start free trial* → Paddle's test card `4242 4242 4242 4242`, any future date, any CVC.
- Check each: purchase, **Restore purchases** (phone), **Change or cancel**, and that a cancelled plan says *Cancelled… You keep your plan until…*. Paddle's webhook simulator doesn't work with RevenueCat — use real sandbox purchases.

When all three work in sandbox, repeat step 5 in Paddle production and set `REVENUECAT_ALLOW_SANDBOX` to empty in Vercel.
