# PawPilot — Product Requirements Document (PRD)

> **Status:** Phase 0 draft for owner review · **Version:** 0.1 · **Date:** 2026-11-12
> **Source of truth:** "PawPilot — Complete Product, Design & Development Master Command" (the master command).
> Every requirement in the master command is tracked one-by-one in [`FEATURE_CHECKLIST.md`](./FEATURE_CHECKLIST.md). This PRD explains *what* and *why*; the checklist guarantees nothing is dropped.

---

## 1. Product summary

| | |
|---|---|
| **Name** | PawPilot |
| **Tagline** | Your pet's entire care life, under control. |
| **Core promise** | "Upload your pet's paperwork once. PawPilot organizes what happens next." |
| **Category** | Pet-care management platform for dog and cat owners |
| **Market** | United States (primary) |
| **Platforms** | Website (Next.js), iOS app and Android app (React Native + Expo), one shared backend (Supabase) |

PawPilot turns scattered pet paperwork (invoices, vaccine certificates, prescriptions, discharge notes, insurance papers) into organized, confirmed records that drive reminders, family task-sharing, expense tracking, insurance claim packs and vet-bill understanding.

### 1.1 What PawPilot is not
- Not a veterinary diagnosis or medical-advice tool.
- Not an insurer, insurance broker, or claim submitter (claim packs are prepared for the owner to submit themselves).
- Not a lender or financial-aid provider (it helps owners *find and organize* legitimate assistance).
- Not a GPS/live-location tracker (the Lost Pet pack is an information document).
- Not a shop, booking marketplace, or services marketplace. (The visual reference screenshot shows "Shop", "Services", "Bookings", "Training" — these are **out of scope** unless the owner adds them later; see `DECISIONS.md` D-015.)

### 1.2 Positioning
Value comes from the **combination** of:
1. AI-powered pet paperwork management.
2. Connected health and care organization.
3. Family and caregiver coordination.
4. Pet expenses and insurance organization.
5. Vet bill understanding and financial-assistance discovery.
6. Shareable pet health information.

**Rule:** marketing copy and UI must never claim any single feature is unique to PawPilot unless verified. Compete on integration quality, reliability, usability, security and trust.

---

## 2. Target customers and core jobs

| Persona | Main job PawPilot does for them |
|---|---|
| Dog owner / cat owner | Keep records, vaccines, meds and costs in one place |
| Multi-pet household | Per-pet dashboards + whole-household overview |
| Senior-pet owner | Track ongoing medications, conditions, frequent visits, rising costs |
| Owner managing recurring medication | Reliable dose reminders, refill reminders, adherence history |
| Owner of pet with ongoing care needs | Health timeline, vet visit prep, handover reports |
| Regular pet-sitter user | Time-limited Sitter Mode, handover report, emergency card |
| Family sharing responsibilities | Household roles, task assignment, responsibility matrix |
| Owner wanting organized medical/insurance docs | AI Care Inbox, Insurance organizer, Claim Pack Builder |
| Owner struggling with vet costs and paperwork | Vet Bill Rescue, estimate comparison, financial assistance finder |

### 2.1 Key connected workflows (the "glue")
1. **Upload → Understand → Confirm → Act.** Owner uploads an invoice → AI extracts clinic, date, line items, meds, vaccines, follow-ups → owner reviews/corrects/confirms → confirmed data creates: an expense (Pet Wallet), health-timeline entries, medication records and reminders, vaccination records with *stated* next-due dates, follow-up appointments. Source document stays linked to everything it created.
2. **Estimate → Explain → Compare → Ask → Fund → Track.** Vet Bill Rescue: upload estimate(s) → plain-English explanation → side-by-side comparison → neutral question list for the vet → find verified assistance programs by ZIP → organize an application pack → track out-of-pocket.
3. **Going away → Sitter Mode.** Owner selects pets, dates, visible info, instructions → sitter gets a simple time-limited view → access auto-expires → handover report & emergency card available offline on the sitter's phone.
4. **Vet appointment → Vet Visit Prep.** From an upcoming appointment, generate an editable summary (history, meds, allergies, weight trend, owner observations, questions) → PDF or intentional share.
5. **Claim time → Claim Pack.** From confirmed invoices + records → chronological PDF pack + checklist → owner submits to insurer → tracks status manually.

---

## 3. Platforms

### 3.1 Website (Next.js)
- Fully functional product, not just marketing: every module available.
- Responsive desktop, tablet and mobile-browser layouts.
- Public pages: landing, features, pricing, privacy policy, terms, support/contact, help center/FAQ — SEO-friendly (server-rendered, metadata, sitemap, robots, structured data).
- Registration, login, dashboard, account and subscription management.
- Accessible layouts; proper loading, empty, success, error states on every screen.

### 3.2 iOS app and 3.3 Android app (React Native + Expo + Expo Router)
- Native navigation (no WebView wrapping of the website).
- Camera capture (multi-page document scanning flow), photo library, document/PDF picker.
- Push notifications (Expo Notifications → APNs / FCM).
- Secure authentication (tokens in the device keychain/keystore).
- Deep links + universal links / Android App Links (invites, share links, notification taps).
- In-app subscriptions via RevenueCat (App Store / Google Play billing), restore purchases.
- Offline access to selected emergency information (Emergency Pet Card, sitter instructions).
- Proper permission prompts with clear explanations; graceful handling of denial.
- App lifecycle handling (session refresh on resume, background → foreground re-sync).
- App Store and Google Play ready (icons, splash, privacy manifests, store listings, account deletion in-app).

### 3.4 Shared platform rules
- One account across all three platforms; same pets, documents, records, reminders, expenses, caregivers, settings.
- Changes sync across devices (server is source of truth; realtime refresh where useful).
- Consistent business logic from shared TypeScript packages (validation, permissions, subscription limits).
- Platform-specific UX where appropriate (mobile bottom tabs vs web sidebar, native pickers, haptics).

---

## 4. Functional requirements by module

> Each module lists **must-haves** (from the master command) and **product notes** (how we will interpret them). Requirement IDs (e.g., `M04-12`) refer to `FEATURE_CHECKLIST.md`.

### M01 — Authentication and account management
**Must-haves:** email registration; email verification; login; logout; forgot password; password reset; secure session management; session expiration and refresh; optional Google sign-in; optional Apple sign-in; user profile; profile editing; account security settings; notification preferences; privacy preferences; subscription information; data export; account deletion; re-authentication for sensitive actions; clear error messages; rate limiting on auth-sensitive endpoints; protection against unauthorized account access.

**Guided onboarding (skippable steps, resumable later):**
1. Create account → 2. Add first pet → 3. Upload existing records → 4. Configure basic reminders → 5. Invite household members → 6. "How PawPilot works" explainer.
An onboarding progress card stays on the dashboard until all steps are done or dismissed.

**Product notes**
- If Google sign-in is offered on iOS, Sign in with Apple is also offered (App Store guideline 4.8 — see `LAUNCH_RISKS_AND_COMPLIANCE.md`).
- "Sensitive actions" requiring recent re-authentication (≤ 10 minutes): change email, change password, delete account, export all data, transfer household ownership, create a public-ish Lost Pet link.
- Error messages never reveal whether an email is registered (prevents account enumeration).
- Account security settings: change password, see active sessions where practical, sign out of all other devices, connected sign-in methods.
- Minimum age for an account holder: 18 (account holders); household invitees 13+ (decision D-018).

### M02 — Multiple pet profiles
**Fields:** name; profile photo; species (dog/cat); breed; date of birth **or** estimated age; sex; weight (with unit, default lb); color; microchip number (optional); adoption date; spayed/neutered status; allergies; sensitivities; owner-entered medical conditions; special care notes; primary vet clinic; emergency vet clinic; vet contact details; insurance provider; insurance policy details (optional); custom notes.

**Each pet has its own:** dashboard; medical history; document collection; medication list; vaccination history; preventive-care schedule; appointments; expenses; care reminders; caregivers and permissions; health timeline.

**Actions:** add, edit, archive (hidden from day-to-day views, reversible), delete (permanent, with confirmation and re-typed pet name; documents deleted from storage by background job).

**Notes:** species limited to dog and cat at launch (the reference image shows a rabbit — out of scope). Breed is a searchable list plus free text ("Mixed / Other"). Weight entries also create weight measurements in the health timeline so trends work.

### M03 — Main dashboard
**Includes:** welcome section; pet selector; multi-pet overview; today's care tasks; upcoming appointments; medication reminders; upcoming vaccinations; preventive-care reminders; missed/overdue tasks; recent uploaded documents; recent vet visits; family/caregiver activity; assigned tasks ("assigned to me"); monthly pet expenses; important alerts (e.g., documents needing review, sitter access ending, refill due, failed processing); emergency information shortcut; quick actions.

**Quick actions:** Add pet · Upload document · Add medication · Add appointment · Add expense · Create reminder · Invite caregiver · Open Pet Wallet · Open Vet Bill Rescue.

**Rules:** cards appear only when they have real data or a helpful first-step empty state; no empty charts, no fake activity. Permission-aware (a caregiver without expense permission never sees the expense card).

### M04 — AI Pet Care Inbox
**Document types:** vet invoices; vet estimates; vaccination certificates; prescriptions; discharge summaries; lab reports; blood test reports; imaging-related documents; treatment plans; medication instructions; preventive-care records; pet insurance documents; insurance claim documents; vet visit summaries; other pet-related PDFs/images.

**Uploads:** PDF, JPG, JPEG, PNG. Validate size (default max 20 MB per file, configurable per plan), type (by content "magic bytes", not just extension), page count (default max 30 pages), and show clear upload errors with retry. Mobile: camera multi-page capture produces one PDF.

**Extraction targets:** document type; associated pet; vet clinic; provider name; document date; visit date; medication names; dosage *exactly as written*; frequency *exactly as written*; start/end dates when stated; vaccine name; vaccination date; *explicitly stated* next due date; treatment information; invoice items; itemized costs; taxes; fees; total; insurance information; explicit follow-up instructions.

**Review & confirmation:** original document shown side-by-side with extracted fields; confidence/uncertainty shown per field; low-confidence or conflicting fields highlighted "Needs review"; owner can correct, confirm or reject each field; **only confirmed fields can create verified records or reminders**; source document link preserved on every created record; confirmation and later edits recorded (who, when, old → new).

**Document management:** search; filters (pet, type, date); sorting; preview; download; rename; categorize; archive; delete; upload history; duplicate warnings.

**Smart duplicate detection:** exact duplicates via SHA-256 file hash; near-duplicates via perceptual image hash (images) and text fingerprint + metadata (same pet, same clinic, same date, same total). On detection: warning, show the potential match, side-by-side compare, "Keep both" or "Remove one". **Never auto-delete.**

**Hard rule:** never silently turn uncertain AI extraction into confirmed medical information.

### M05 — AI Pet Paperwork Assistant
Chat-style assistant answering questions from the user's **authorized** documents and records only (e.g., explain an invoice, summarize last visit, list meds on a prescription, follow-up instructions, vaccination history, compare two records, questions for the vet, last recorded weight, documents uploaded this month, documents mentioning a medication).

**Requirements:** plain English; in-app citations linking to the exact documents/records used; pet-specific context; respects household permissions; searches only authorized data; explains uncertainty; labels facts as "From document (AI-extracted, confirmed/unconfirmed)" vs "Owner-entered"; never invents missing information; never claims to have read a failed/unprocessed document; never exposes another member's restricted data.

**Medical safety — the assistant must not:** diagnose; prescribe; recommend dosage changes; override a veterinarian; declare a treatment unnecessary; make unsupported medical claims. Emergency wording ("not breathing", "seizure", "ate chocolate", "hit by car" etc.) triggers an immediate, prominent "Contact your veterinarian or an emergency animal hospital now" response with the pet's saved emergency vet contact.

### M06 — Pet health records and timeline
Record types: vet visits; vaccinations; medications; treatments; procedures; surgeries; lab reports; weight measurements; allergies; owner observations; follow-up instructions; other health events.
Each record: pet; type; date; description; notes; related document; vet provider; created by; last updated; edit history.
Features: chronological timeline; search; filters; edit; delete; document links; export (PDF + CSV).
Every record carries a **provenance badge**: *Confirmed from document* · *Owner-entered* · *AI-extracted (unconfirmed — not used for reminders)*.

### M07 — Medication management
Fields: pet; name; dosage as prescribed/entered; frequency; start date; end date; instructions; prescribing vet; notes; prescription attachment; refill information (quantity, refills remaining, pharmacy, refill-reminder lead time).
Features: schedule; daily reminders; multiple daily reminders; start/end handling; upcoming view; completed log; skipped log; missed-reminder status; refill reminders; history; calendar view; caregiver assignment; notification settings; edit; discontinue (keeps history).
**Important distinction:** reminder status (scheduled → sent → delivered/failed → acknowledged/unanswered) is tracked **separately** from administration status (given / skipped / not recorded). An unanswered reminder is shown as "No response recorded", never as "Not given".
**Never** calculate, modify, or recommend a different dosage. Dosage is free text, displayed verbatim.

### M08 — Vaccination and preventive care
Vaccination fields: pet; vaccine name; date administered; confirmed next due date; vet clinic; related document; notes.
Preventive-care reminders: flea; tick; heartworm; grooming; dental care; routine checkups; custom.
Features: recurring reminders; upcoming; overdue; completed status; history; attachments; calendar integration (shows on shared calendar + ICS export).
**Never invent schedules or due dates.** Due dates come only from the owner or an explicitly stated, owner-confirmed document date. Recurrence intervals are chosen by the owner (no pre-filled medical intervals).

### M09 — Family and caregiver management
Household creation; invitations (email + link); acceptance; expiration (default 7 days); revocation; role-based permissions; pet-specific access; member removal; caregiver activity.
Roles: Owner · Family member · Caregiver · Pet sitter (with role templates; owner can customize per person).
Owner controls per person: which pets; which information categories (health, documents, expenses, insurance, contacts); can edit records; can complete tasks; can view expenses; can manage documents; can invite others.
**Task assignment:** feeding, medication, grooming, appointment, custom tasks; due dates; recurring tasks; instructions; completion tracking; notes; optional photo proof; notifications. **Least-privilege by default** (new invitee templates start minimal).

### M10 — Temporary Pet Sitter Mode
Owner: selects pets; sets access start and expiry; selects visible info; adds feeding instructions, medication instructions, care tasks, emergency contacts, vet clinic details, important pet info; reviews active sitter access; revokes immediately.
Access **automatically expires** (enforced by the database permission check at every request, not only by a scheduled job). Sitters never get unrestricted household access.
Sitter UI (simple, large type): pet photos; feeding instructions; medication instructions; today's tasks; emergency info; vet contacts; owner contact details. Works for sitters who create a free account; a sitter account does not consume the sitter's own plan limits.

### M11 — Shared care calendar
Events: vet appointments; medication schedules; vaccinations; preventive care; grooming appointments; recurring care tasks; sitter assignments; custom reminders.
Views: day, week, month. Filters: pet, household member, event type, completion status.
Create, edit, cancel; recurring events (RRULE, "this / this and following / all" edits); reminder configuration; completion status; notifications; timezone support (each event stored with IANA timezone); correct DST handling (a 8:00 AM daily med stays 8:00 AM local across DST changes).
Calendar integration: per-user private ICS subscription URL (revocable) so events appear in Apple/Google Calendar (read-only). Two-way Google Calendar sync is out of scope for v1 (decision D-012).

### M12 — Pet Wallet: expenses and insurance
Expense categories: vet visits; medication; food; grooming; insurance premiums; supplies; preventive care; emergency care; custom.
Expense fields: pet; amount; currency (default USD); date; category; provider/store; description; receipt/invoice; payment notes.
Manual entry + invoice-based extraction with human confirmation.
Financial dashboard: monthly; yearly; by category; by pet; history; search; filters; reports; date ranges; downloadable reports (PDF, CSV). Actual expenses are visually distinct from estimates (estimates never count toward "spent").
**Insurance organizer:** company; policy number; start date; renewal date; premium; coverage details; deductible; reimbursement info; and per claim: reference; date; amount; status; reimbursement amount; notes; related documents. Never promise coverage or reimbursement.
**Claim Pack Builder:** select pet → invoices → medical records → prescriptions → other docs → auto-order chronologically (owner can reorder) → checklist review → generate downloadable PDF pack (cover sheet + index + merged documents) → track claim status manually. Never claims automatic submission.

### M13 — Vet Visit Prep
Sections: pet profile; medical history; current meds; allergies; recent vet records; previous visits; owner observations; questions for the vet; relevant documents; weight history.
Owner can choose sections, edit text, add questions, remove sensitive/irrelevant info, preview, download PDF, share intentionally (expiring link or native share sheet). Nothing is shared automatically.

### M14 — Pet Health Passport
Selected: photo; name; species & breed; key profile info; emergency contacts; vet clinic; allergies; current meds; vaccination records; important health info; selected supporting documents.
Downloadable PDF; controlled sharing; temporary share links with expiry; immediate revocation; permission controls (which sections, whether documents downloadable). **Never public by default.**

### M15 — Emergency Pet Card
Shows: photo; name; emergency contact; vet clinic; emergency vet contact; allergies; current meds; important owner notes; **last-updated date**.
One tap from dashboard and pet screen (and app home-screen quick action on mobile). Readable high-contrast layout. Downloadable (PDF / image). Secure offline copy on mobile (encrypted on device). Footer disclaimer: not a substitute for professional emergency veterinary care.

### M16 — Household Responsibility Matrix
Grid: household members × responsibilities (feeding, medication, grooming, walking, appointments, preventive care, pet-sitter duties, custom). Each cell shows assigned person, frequency, completion status, overdue status, upcoming items. Highlights **unassigned** responsibilities and **overlapping** assignments. Filter per pet.

### M17 — Medication adherence history
Shows scheduled reminders; reminder delivery status where available (Expo push receipts); completed confirmations; skipped confirmations; missed (unanswered) reminders; refill history. Clear legend: "Unanswered reminder ≠ dose not given". Export PDF/CSV.

### M18 — Pet care handover report
Selected: pet profile; feeding instructions; medication instructions; schedule; important health info; emergency contacts; vet details; upcoming appointments; assigned responsibilities. Edit, preview, download, controlled sharing with expiration.

### M19 — Pet care cost forecast
Inputs: recurring expenses; upcoming known expenses; owner-entered medication costs; insurance premiums; grooming; routine care; custom expected costs. Shows estimated monthly and yearly totals. Labeled **"Estimate — not a guarantee of future costs."** Owner edits assumptions; compare estimate vs actual by month.

### M20 — Life-stage checklists
Templates: puppy; adult dog; senior dog; kitten; adult cat; senior cat. Content = general **organizational** guidance (e.g., "Store your vet's after-hours number", "Upload adoption paperwork", "Ask your vet about a dental-care plan") — not medical schedules. Mark complete; notes; set reminders; hide irrelevant items; progress view. Disclaimer that it does not replace veterinary advice. Template content reviewed before launch (ideally by a licensed vet — see risks).

### M21 — Smart search
Global search across pets, documents (incl. extracted text), health records, medications, vaccinations, appointments, expenses, insurance claims, care tasks, notes. Keyword search; filters; pet-specific; date ranges; document categories; result previews with highlighted matches. Natural-language search ("Find the invoice from my last vet visit", "Show all documents uploaded for my cat in September") via AI query-to-filter translation + semantic (embedding) search. Results limited to the current user's permissions (enforced in the database).

### M22 — Care activity audit trail
Events: document uploads/edits; record creation/edits; task completion; medication confirmation; reminder changes; appointment changes; member invitations/removals; sitter access creation/expiration; access revocation; sharing events; important account changes.
Each entry: actor; action; affected record; timestamp; relevant details (field names changed, not sensitive values). Never stores passwords, tokens, or unnecessary sensitive data. Visible in household activity feed (permission-filtered).

### M23 — Lost Pet Information Pack
Photo; name; species; breed; color/identifying features; microchip number (if provided); owner contact; emergency contact; other identifying info. Generate printable flyer PDF and/or shareable link. Privacy controls: choose which contact details appear (e.g., phone only, or a masked relay email later), link expiry, revocation, clear warning that a shared lost-pet link is intended to be seen by strangers. Not GPS/live tracking.

### M24 — Vet Bill Rescue (major differentiator)
- **A. Upload:** estimates, itemized bills, final invoices, treatment cost breakdowns, supporting docs. Extract clinic, pet name, date, service descriptions, itemized charges, medication costs, consultation fees, lab charges, taxes, additional fees, discounts, total, payment terms. Human confirmation required.
- **B. Plain-English explanation:** what each item appears to represent; what the charge means; unclear descriptions; entries needing clarification; possible duplicates "worth asking about"; estimate vs final invoice differences. Never alleges fraud; never calls a procedure unnecessary.
- **C. Estimate comparison:** side-by-side on services, procedure items, meds, consultation, additional fees, taxes, exclusions, totals, missing/unclear details. Persistent banner: "The lowest price is not necessarily medically equivalent." No ranking by medical suitability.
- **D. Smart Vet Question Generator:** neutral, respectful questions (itemized estimate? complete? possible extra costs? alternative approaches? one-time vs recurring? follow-up included? meds included? payment plans? explain this charge?). Owner can edit/add and export.
- **E. Financial Assistance Finder:** by US ZIP → curated, verified directory (national + state + local programs, teaching hospitals, low-cost clinics, clinics advertising payment plans). Each result: name; description; location/service area; website; contact; eligibility; application requirements; source links; **last-verified date**. Never invents organizations or details. Persistent notice: "Funding, eligibility and availability change — confirm with the organization." (Data approach: decision D-010.)
- **F. Assistance Application Organizer:** save program; requirements; checklist; attach invoices and medical docs; application dates; status; contacts; notes; follow-up dates; export application pack PDF. Never submits or shares without explicit owner action.
- **G. Financial planning:** estimated cost; actual billed; insurance reimbursement (owner-entered); assistance received; remaining out-of-pocket. Estimates vs confirmed payments clearly distinguished.
- **H. Dashboard actions:** upload an estimate; understand a bill; compare estimates; prepare questions; find financial assistance; track applications; view vet cost history.
- **I. Safety rules — never:** diagnose; declare a procedure unnecessary; guarantee assistance; guarantee reimbursement; promise a payment plan; recommend delaying emergency care; call two estimates medically equivalent based on price; auto-submit claims/applications. Urgent situations → "Contact your veterinarian or an emergency animal hospital immediately."

### M25 — Notification center
Categories: medication; appointment; vaccination; preventive care; caregiver tasks; missed tasks; household invitations; sitter access; document processing updates; important account alerts; subscription alerts.
Channels: push; in-app; email where appropriate. Read/unread; history; preferences; per-category per-channel settings; quiet hours (non-urgent notifications held until quiet hours end; medication reminders configurable to bypass); snooze (10 min / 1 h / custom); timezone handling; duplicate prevention (unique delivery keys). No repetitive spam: missed-task follow-ups limited to one per occurrence.

### M26 — Global settings and support
Account (name, email, photo, password, security, active sessions) · Household (members, roles, pet access, invitations, permissions) · Notifications (push, email, quiet hours, timezone, reminder defaults) · Subscription (plan, billing info, entitlements, renewal, upgrade, downgrade, cancel, restore purchases on mobile) · Data & privacy (export, delete account, privacy controls, shared-link management, connected services) · Help & support (help center, contact support, FAQs, report a problem, feedback, privacy policy, terms).

---

## 5. Subscription plans (initial hypothesis — all limits configurable)

All numbers live in one central config (`packages/shared/src/plans.ts` mirrored into the `plan_definitions` table). Nothing is hard-coded elsewhere.

| Capability | Free | Plus (proposed $2.50/mo*) | Family (proposed $5.99/mo*) |
|---|---|---|---|
| Pets | 1 | 3 (proposed) | 10 (proposed) |
| Household members (besides owner) | 1 (proposed) | 2 (proposed) | 8 (proposed) |
| Document storage | 250 MB (proposed) | 2 GB | 10 GB |
| AI document extractions / month | 3 (proposed, to let users try) | 30 | 100 |
| AI assistant messages / month | 10 (proposed) | 150 | 500 |
| Manual health records, basic reminders | ✓ | ✓ | ✓ |
| Searchable document management | Basic keyword | ✓ full + natural language | ✓ |
| Advanced reminders (multi-daily, refill, quiet hours) | — | ✓ | ✓ |
| Expense tracking / Pet Wallet | — | ✓ | ✓ |
| Vet Visit Prep, downloadable reports | — | ✓ | ✓ |
| Temporary Sitter Mode | — | — | ✓ |
| Insurance organizer & Claim Pack | — | — | ✓ |
| Advanced caregiver coordination (matrix, assignment) | — | — | ✓ |
| Vet Bill Rescue | Assistance Finder free (proposed) | ✓ | ✓ |
| Emergency Pet Card | ✓ (safety feature, always free — proposed) | ✓ | ✓ |

\*Prices to be confirmed: App Store price points, annual pricing, trials (decision D-007). Monthly + annual billing, trials if enabled, upgrade, downgrade, cancellation, restore, payment-failure grace period, expiration handling, server-side verification, cross-platform entitlement sync.

**Downgrade rule:** data is never deleted on downgrade. Over-limit items become read-only (e.g., pets beyond limit are viewable but not editable; sitter links are revoked; AI features paused) until the user upgrades or reduces usage.

---

## 6. Non-functional requirements (summary — details in other docs)

| Area | Requirement | Doc |
|---|---|---|
| Security & privacy | RLS on every table, private storage, signed URLs, server-side AI, audit logs, no secrets in clients | `SECURITY_PLAN.md` |
| Performance | p95 API < 500 ms for reads; dashboard first paint < 2.5 s on 4G; pagination everywhere | `ARCHITECTURE.md` |
| Reliability | Background processing with retries; idempotent jobs; daily backups (Pro plan) | `ARCHITECTURE.md` |
| Accessibility | WCAG 2.2 AA target on web; screen-reader labels; 44×44 pt touch targets; dynamic type | `ARCHITECTURE.md` §Design |
| Language | Plain English, US spelling, no jargon in UI | — |
| Units | US defaults (lb, °F, MM/DD/YYYY, USD) with user setting for kg | — |
| Testing | Automated unit, integration, RLS, E2E; manual test scripts for device features | `IMPLEMENTATION_PLAN.md` |

---

## 7. UX and visual direction

**Reference:** the owner-supplied mockup (three phone screens: Home, My Pets, Pet detail). We adopt its *feel*:
- Warm cream/off-white backgrounds, soft caramel-brown primary accent, generous rounded corners (16–24 px), soft shadows, pastel icon tiles (mint, sky, peach, lavender) for categories.
- Friendly greeting header, circular pet avatars with species label, large pet hero card with quick stats chips (sex, age, weight), segmented tabs (Overview / Health / Routine / Documents), "Next care due" list with relative-date pills (e.g., "In 7 days", "Tomorrow").
- Bottom tab bar on mobile.

**We deliberately change:**
- Tabs become **Home · Pets · Inbox (center upload button) · Calendar · More** (not Services/Shop/Bookings).
- Status chips like "Good Health" / "Active & Happy" are **not** used — PawPilot does not assess health. Replace with factual chips: "Vaccines: 1 due soon", "2 active meds", "Last visit: Sep 22".
- "Book an Appointment" becomes "Add appointment" (no vet booking integration exists).
- Weight shown in lb by default for the US.
- Stock photos only in marketing pages; app shows the owner's own pet photos, with a friendly illustrated placeholder when none.

Full design system (palette tokens, typography, spacing, radius, shadows, icons, components, states) is specified in `ARCHITECTURE.md` §9.

### 7.1 Navigation
**Website sidebar:** Dashboard · My Pets · Care Inbox · Health Records · Medications · Calendar · Family & Caregivers · Pet Wallet · Vet Bill Rescue · Reports · Settings. Global search (⌘K) and notification bell in the top bar; pet switcher in the header.
**Mobile:** bottom tabs Home · Pets · ⊕ Inbox · Calendar · More. "More" holds Health Records, Medications, Family & Caregivers, Pet Wallet, Vet Bill Rescue, Reports, Assistant, Settings, Help. Floating "Ask PawPilot" assistant entry on pet screens.
**Reports hub** groups: Vet Visit Prep, Health Passport, Emergency Card, Handover Report, Lost Pet Pack, Claim Packs, Expense reports, Adherence export, Timeline export.

---

## 8. Content and safety principles (apply everywhere AI or health info appears)
1. Extracted ≠ confirmed. Unconfirmed data is labeled and never drives reminders.
2. No diagnosis, prescriptions, dosage advice, or "unnecessary" judgments.
3. Emergencies → contact a vet / emergency hospital immediately (with saved contacts shown).
4. No invented dates, schedules, organizations, or numbers.
5. Never claim to have read a document that failed processing.
6. Money: never guarantee coverage, reimbursement, assistance, or payment plans; estimates labeled as estimates.
7. Sharing is always an explicit owner action; links expire and can be revoked.

---

## 9. Out of scope for v1 (explicitly)
Two-way calendar sync with Google/Outlook · automatic insurance claim submission · vet-clinic system integrations (PIMS) · in-app vet booking · telehealth · marketplace/shop · GPS tracking · species other than dogs and cats · non-US localization. Each could be a later roadmap item.

## 10. Success metrics (for after launch)
Activation (pet added + 1 document confirmed in 7 days) · documents confirmed per active user · reminder acknowledgment rate · household invites accepted · Plus/Family conversion · AI cost per paying user (target < 20% of net revenue) · crash-free sessions > 99.5% · support tickets per 100 users.
