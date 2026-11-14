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

## C. Decisions made during Phase 1 (2026-11-12)

| ID | Decision | Why | Status |
|---|---|---|---|
| D-013 | **Applied default:** web and mobile are built together in each phase | Owner said "start building" without choosing; recommended default | Applied — reversible |
| D-015 | **Applied default:** reference-image look (cream, caramel, rounded cards, pastel tiles); no Shop/Services/Bookings, no "Good Health" badges, dogs & cats only, lb default | Recommended default | Applied — reversible |
| D-018 | **Applied default:** account holders 18+ (checkbox at sign-up), invitees 13+ (enforced when invitations ship) | Recommended default | Applied — reversible |
| D-025 | **The API reads/writes Postgres directly through Supabase's connection pooler**, inside a transaction that switches to the `authenticated` role with the caller's verified claims — so Row Level Security applies to server code. Supabase JS is still used for Auth (and later Storage). New secret env var: `DATABASE_URL` | Real multi-statement transactions (the spec requires them), and the whole API can be tested against a plain local Postgres. Same mechanism Supabase's own REST layer uses | Applied |
| D-026 | Next.js 16 "Cache Components" is **off**; signed-in pages render per request | Every app page reads the session; the extra complexity buys nothing yet | Applied |
| D-027 | Mobile styling uses React Native StyleSheet + the shared design tokens (not NativeWind). Web and mobile component libraries live inside each app (`apps/web/src/components/ui`, `apps/mobile/src/components/ui`) instead of separate packages | NativeWind v4 needs Tailwind 3 while the website uses Tailwind 4; one token source keeps them consistent. Fewer packages = simpler builds | Applied (amends D-002/D-004) |
| D-028 | Fonts are self-hosted from npm (Plus Jakarta Sans via @fontsource / @expo-google-fonts), not loaded from Google at runtime | Privacy (no third-party font requests) and reliable builds | Applied |
| D-029 | Mobile sessions are stored encrypted: AES-256-GCM key in iOS Keychain/Android Keystore (SecureStore), ciphertext in the app's private SQLite store | Sessions are too large for SecureStore alone; this keeps them unreadable without the device-protected key | Applied |
| D-030 | All storage buckets have **no direct client access**; every file read/write will go through server-issued signed URLs | Simplest, strictest model; matches SECURITY_PLAN | Applied |
| D-031 | Caramel primary darkened to `#9E6236` and success green to `#2A7453` | The automated contrast test found the original shades just under WCAG AA (4.34:1 and 4.41:1) | Applied |
| D-032 | One owned household per account | A household carries the subscription; prevents stacking multiple free households | Applied — revisit if owners need two homes |

## D. Decisions made during Phase 2 (2026-11-12)

| ID | Decision | Why | Status |
|---|---|---|---|
| D-033 | **Photos are served through a permission-checked API route** (`/api/v1/pets/:id/photo`, `/api/v1/me/photo`) instead of handing out signed storage links. The URL carries a version number so phones and browsers can cache safely | Works the same with website cookies and the phone's sign-in token, a link can't be passed around to strangers, and the permission check runs on every request. Amends D-030 for photos; large documents (Phase 3) will still use short-lived signed links | Applied |
| D-034 | Every uploaded photo is **re-encoded on the server** (JPEG, longest side 1024 px, plus a 256 px square thumbnail). Location (GPS) and camera details are removed. Files are checked by their real content, not their name | Privacy (phone photos often contain your home's location) and safety (a file pretending to be a photo is rejected). The apps shrink photos first so uploads are quick | Applied |
| D-035 | **Vets and other contacts belong to the household**, not to one pet. Each pet points to a primary vet and an emergency vet from that list. A sitter can read contacts only during their access window | Most homes use one clinic for every pet; entering it once avoids mistakes. Sitters need the vet's number most | Applied |
| D-036 | Weights are stored **in the unit they were entered** and converted only for display (lb by default) | No rounding drift; the original reading is always kept | Applied |
| D-037 | **Archived pets don't count toward the plan's pet limit**; restoring one is blocked if it would go over the limit (with a clear message). Only the household owner can archive or delete, and deleting requires typing the pet's name | Lets a Free-plan family keep records for a pet who passed away and still add a new one, without a way to exceed the limit | Applied |
| D-038 | Your **profile photo is visible only to you** for now | Households have one member until invitations ship; in Phase 5 it will also show to people in your household | Applied — revisit in Phase 5 |
| D-039 | Known limitation: the pet and contact lists show everything from **all households you belong to**. Today everyone has exactly one household, so this has no effect | A household switcher arrives with invitations in Phase 5, and the lists will follow the selected household | Open — Phase 5 |

## E. Decisions made during Phase 3 (2026-11-12)

| ID | Decision | Why | Status |
|---|---|---|---|
| D-040 | **Background work uses PawPilot's own small job queue** (a `jobs` table with row locks) instead of Supabase's `pgmq` add-on. Work starts right after the request finishes, and a scheduler calls `/api/internal/jobs` every minute as a safety net | Works the same on any Postgres (and in our tests), easy to inspect, and retries/backoff are explicit. pgmq can be swapped in later without changing features | Applied |
| D-041 | **AI models**: `gpt-6-luna` reads documents first; only when its reading clearly struggles (amounts don't add up, many unsure values, unknown type) does `gpt-6.1-terra` read it again. Assistant: `gpt-6-luna`. Search vectors: `text-embedding-3-small`. All configurable without code changes | Cheapest model that can do the job, with a stronger fallback only when needed (current list prices: $0.10/$0.50 vs $1/$5 per million tokens) | Applied — will be tuned after live evaluation |
| D-042 | **What is sent to the AI**: only the document (its text, or page pictures when it's a scan) — never your name, email, address or pet names. Requests are sent with "don't store". Pet matching is done by PawPilot after the AI replies | Least data needed for the job | Applied |
| D-043 | **AI reading needs the uploader's explicit consent** ("Let AI read documents" in Privacy). Without it, documents are still stored, previewed and searchable (PDF text is extracted on our own server, no AI) | Consent before sending health paperwork to a third party | Applied |
| D-044 | **Three spending guards**: each plan's monthly allowance (Free: 3 reads / 10 questions), a site-wide daily ($5) and monthly ($10) cut-off inside PawPilot, and OpenAI's own hard project limit. When a guard trips, documents wait and are read later — nothing is lost, and allowances are given back when PawPilot couldn't do the work | Costs can never run away, even with a bug or abuse | Applied |
| D-045 | **Uploads go in 4 MB pieces through our own server** (resumable), not directly to storage | Keeps the "no direct client access to storage" rule (D-030), stays under hosting request-size limits, and lets a dropped upload resume | Applied |
| D-046 | **Photos of paperwork are re-saved on upload** (rotation fixed, location/camera details removed). PDFs are stored exactly as uploaded | Privacy; a PDF is kept byte-for-byte as the original record | Applied |
| D-047 | **Every document belongs to one pet** (chosen at upload; can be moved later). If the AI sees a different pet's name, the review screen says so | Simple, clear permissions per pet. Splitting one invoice across two pets comes with expenses in Phase 6 | Applied — revisit in Phase 6 |
| D-048 | **Confirmed details whose section doesn't exist yet are kept, not dropped**: weights and clinics are saved right away; medications, vaccinations, follow-ups, invoice items and insurance details are stored as confirmed items and offered for import when Medications/Vaccinations (Phase 4) and Pet Wallet (Phase 6) ship | Matches the plan's "nothing is dropped" rule without building Phase 4/6 features early | Applied |
| D-049 | **Documents are shown as page pictures made on our server** (web and phones), with download of the original. No PDF plugin or in-page PDF frame | The site forbids being framed (security header); pictures work identically on every device and never run PDF scripts | Applied |
| D-050 | **HEIC photos** (iPhone default): the phone app converts them to JPG before upload; the website asks for JPG/PNG | Avoids adding a HEIC decoder on the server; nearly all HEIC uploads come from the iPhone app anyway | Applied |
| D-051 | **Malware scanning of uploads** stays a Phase 10 decision (D-024). Today: real file-type checks, images re-encoded, PDFs opened with scripting disabled, files only ever served with download/no-sniff headers | Reasonable protection now; full scanning choice needs cost input | Open — Phase 10 |

## F. Decisions made during Phase 4 (2026-11-13/14)

| ID | Decision | Why | Status |
|---|---|---|---|
| D-052 | **Times are stored as "wall clock time + time zone"**, and the household's time zone is the one that counts. When clocks change: a time that doesn't exist (2:30 AM on the spring-forward night) happens one hour later (3:30 AM); a time that happens twice (1:30 AM on the fall-back night) fires once, the first time. Monthly on the 31st falls on the last day of shorter months. | "8:00 AM" must stay 8:00 AM all year; nothing is skipped or doubled | Applied — tested for America/New_York March and November |
| D-053 | **One reminder engine for everything** (doses, appointments, vaccinations, preventive care, refills, custom events). Each has one schedule; the individual moments are created a few days ahead. The calendar is calculated from the schedules, so it can show any month. | One place for snooze, dedupe, quiet hours and "done" instead of five | Applied |
| D-054 | **Notification rules**: one notification per person per reminder stage (a database rule makes duplicates impossible); no alerts for moments that had already passed when the schedule was created, or more than 6 hours late after an outage; quiet hours hold phone alerts (not the in-app list) until they end; medication reminders bypass quiet hours unless you turn that off; a held alert is dropped if someone already handled it. | Reminders must be trustworthy, never spammy | Applied |
| D-055 | **Phone notifications go through Expo's push service** (free), which hands them to Apple and Google. We read Expo's "receipts" to show delivered/failed and to switch off phones that uninstalled the app. | No per-message cost; one integration for both platforms | Applied on the server — phones can register once your Expo/EAS project exists |
| D-056 | **Email through Resend**, only for categories where you turn email on (default: appointment reminders and important account alerts). Without a Resend key the email option is hidden; nothing else changes. | Low cost, simple, optional | Applied — needs your Resend key + domain to send for real |
| D-057 | **A dose nobody logged is "Not logged"** — never "missed" or "not given". After 60 minutes the dose shows as Not logged; each person gets one follow-up ("Nobody has logged this dose yet") after the delay they choose. The reminder's status and the dose log are stored separately. | We can't know whether the pet got the dose; wrong claims in a medical log are harmful | Applied |
| D-058 | **Vaccination next-due dates are never calculated.** The database refuses a due date without a source ("you entered" or "from a document you confirmed"). Editing a document's date makes it yours. | Vaccine schedules are a vet's decision | Applied |
| D-059 | **Confirmed document details wait in "Ready to add"** on the pet's Health page. Nothing becomes a medication, vaccination or reminder until you press Add (you can edit first). | You stay in control; AI output never turns into reminders by itself | Applied |
| D-060 | **Editing a repeating event asks "only this one / this and following / all"**. Appointments are single events; medications and preventive care repeat through their own schedules. | Matches what people know from other calendars | Applied |
| D-061 | **Private calendar link (ICS)**: a long secret link per person per household; only a fingerprint of it is stored; making a new one or pressing "Turn off" kills the old one. It shows only what that person is allowed to see. | Lets Google/Apple/Outlook Calendar show PawPilot events without giving them your password | Applied |
| D-062 | **All reminder features are on every plan for now.** Which ones become Plus-only is decided with subscriptions (Phase 8). | Limits are configuration; no need to guess early | Open until Phase 8 |
| D-063 | Mobile tabs are now **Home · My Pets · Calendar · Inbox · Settings**; the Assistant opens from Home, notifications from the bell on Home. | Five tabs is the practical maximum on phones | Applied |
