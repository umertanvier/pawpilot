# Phase 6 — Pet Wallet, cost forecast and Vet Bill Rescue · Milestone report

**Date:** 2026-11-30

**Status:** built and tested on the website, API and database. Bill explanations with AI were tested against a stand-in that returns both safe and deliberately unsafe wording. The iPhone and Android screens are built, type-checked and bundled, but have not been opened on a phone yet.

**Three things to know before you try it:**
- **Decision D-010 (where the Assistance Finder's listings come from):** you hadn't chosen before Phase 6, so I went with the free option I recommended — **(a) a curated directory that a person verifies**. I did **not** add Google Places (option b): it charges per search and needs your approval. Details in `DECISIONS.md` D-072.
- **The directory starts empty for users on purpose.** I researched 43 candidate listings (national funds, payment options, 32 veterinary teaching hospitals) from each organization's own website. They are stored as *unverified*, and users only ever see verified listings, so **someone has to check each one** before launch (how-to below).
- Your development household is on the **Free plan**. The Assistance Finder and applications work there. For the Pet Wallet and the rest of Vet Bill Rescue use Plus, and for insurance and Claim Pack use Family: in the Supabase SQL editor run `update public.subscriptions set plan_code = 'family' where household_id = '<your household id>';` (the id is on Settings → Household). Real plan purchases arrive in Phase 8.

New decisions from this phase are logged in `DECISIONS.md` as D-072 to D-080. All of them can be reversed.

---

## 1. What was implemented

### Database (3 new migrations, 15 in total)
19 new tables: `expense_categories`, `expenses`, `insurance_policies`, `insurance_policy_documents`, `insurance_claims`, `claim_documents`, `vet_estimates`, `vet_estimate_items`, `vet_bill_analyses`, `estimate_comparisons`, `vet_question_lists`, `vet_cost_cases`, `financial_assistance_programs`, `program_issue_reports`, `assistance_applications`, `assistance_application_documents`, `cost_forecasts`, `cost_forecast_items`, plus the new notification category "money".
- **Rules the database itself enforces:** plan gates (Pet Wallet, forecast and Vet Bill Rescue need Plus or Family; insurance and Claim Pack need Family; the Assistance Finder is free), per-pet money permissions, documents attached to a claim/application/policy must belong to that pet, categories must belong to your household, a comparison holds 2–4 estimates of the same pet, a directory listing can't be "active" without a verified date and 1–10 source links, users can only ever read active listings.
- **Row-level security** for every table; the audit trail records expense amounts and claim/application status changes.

### Pet Wallet (M12) — website and phone
- **Expenses:** amount, date, pet (or "Shared"), category, paid to, what it was for, payment notes, receipt; **Paid vs Estimated** (estimates never count as spent; a paid expense can't be in the future). 9 standard categories + your own (archive/restore).
- **Ready to add:** money details from invoices you confirmed in the Care Inbox are offered with amount, date and clinic filled in — you check and save. One document → one expense; deleting it offers the document again.
- **Overview:** spent in the last 12 months / this year / last year, monthly chart (with a table view), by category, by pet, "coming up" estimated costs, recent expenses. Search, filters (pet, category, paid/estimated, dates), sorting, "show more".
- **Reports:** CSV (safe to open in Excel) and a PDF report for any filter.
- **Insurance (Family plan):** insurer, plan, policy number, start and renewal dates, premium and how often, deductible and type, reimbursement %, annual limit, coverage (in your words), how to get reimbursed, notes, documents. **Renewal reminder** (3–60 days before) that also appears on the calendar and opens the policy. Every screen says only the insurer can confirm coverage.
- **Claims and Claim Pack:** track reference, dates, amount claimed and received, status (Preparing → Reimbursement received). Choose the pet's invoices, records, prescriptions and other documents, review the checklist, order by date or your own order, and download **one PDF**: a cover with the claim details, checklist and an index with page numbers, then every document. PawPilot never submits anything.

### Cost forecast (M19)
Pre-filled from what PawPilot actually knows — insurance premiums, repeating expenses and costs you marked as estimated. Medications and routine care due are **suggested without a price** for you to fill in. Monthly average, yearly and total; month-by-month estimates next to what you actually paid; by category; 6–36 months ahead; edit or remove any item. Labeled "Estimate — not a guarantee of future costs." everywhere.

### Vet Bill Rescue (M24)
- **Urgent-care notice first**, on the home screen and on any bill mentioning emergency/ICU/toxin.
- **Estimates and bills:** open one you confirmed in the Care Inbox, or type it in line by line (amounts or ranges, quantity, optional lines, totals, tax, fees, discounts, exclusions, payment terms). Each line is sorted into a kind of charge (you can change it).
- **What each charge is:** a built-in glossary of about 60 common vet charges ("This appears to be…"), a check that the lines add up to the total, lines that look alike flagged as a *question*, unclear lines with a suggested question. **Optional AI** for wording the glossary doesn't know — only with your AI consent, only the wording is sent (no names or amounts), and every reply passes the safety filter or is dropped.
- **Estimate vs final bill:** line by line with differences and a neutral summary ("care plans often change…").
- **Compare 2–4 estimates** side by side by kind of charge, with "only on some" flags, totals, exclusions, payment terms and details to ask about — never ranked, always with the "lowest price isn't necessarily equivalent care" notice.
- **Questions to ask your vet:** neutral suggestions (itemized? complete? extra costs? alternatives? one-time vs repeating? follow-ups? medication? payment plans? this particular charge?), plus your own; mark answered with notes; print or share; refresh suggestions keeping your own.
- **Find financial help (every plan):** search by ZIP (national, state-wide and within-distance programs), by dog/cat, distance and kind of help. Each result shows organization, description, service area and distance, eligibility, what they ask for, website/apply link, phone, sources and the date PawPilot last checked it, with the "funding and eligibility change" notice. **Report a problem** on any listing.
- **Applications (every plan):** save a program (or one you found yourself), a checklist built from its requirements, status, dates, amounts asked/received, contact, notes, documents, an **application pack PDF**, and a **follow-up reminder** on the calendar that stops when the application is finished. PawPilot never sends anything.
- **What you'll pay:** link an estimate, final bill, claim and application (or type amounts) → what's left, with every figure's source and whether it's an estimate.
- **Directory editing** (`/admin/assistance`, editors only): checklist of sources to open, "Verified — show it", pause, retire, back to "needs checking", edit (sends it back to "needs checking"), new listings, and the problem-report queue. Every change asks for your password again (10-minute window).

### Also changed
- Navigation: **Pet Wallet** and **Vet Bill Rescue** on the website; Home cards and Settings rows on the phone. Dashboard card "spent this month" and an **Add expense** quick action.
- The per-pet permission editor now has **See expenses**, **Add and edit expenses** and **See insurance details**. They're off for everyone except the owner until you turn them on per person and pet (D-079).
- Calendar items for insurance renewals and application follow-ups open the right page (web and phone); notification links map to the new phone screens.
- Chart colors added to the design tokens (checked for color-blind safety and contrast in light and dark mode).

## 2. What works (verified here)
Run against a real local PostgreSQL with all security rules, a stand-in for OpenAI, and a production build of the website in desktop and phone-size browsers.

- **Pet Wallet:** the Free plan shows what's included instead of a broken page → on Family: add $84.50 at Maple Animal Hospital → a future "paid" expense is refused with "Mark it as estimated instead" → as Estimated it shows under "Coming up", not as spent → custom category "Training", search "academy", edit to $135 → CSV contains it, PDF downloads → policy with renewal reminder "14 days before" → start a claim, the checklist and "never submits" notice show → forecast pre-fills the Acme premium, adding food makes the year exactly $1,721.88 (12 × $45.99 + 12 × $60 + $450).
- **Vet Bill Rescue:** dashboard card and "Add expense" work → an estimate typed in (exam, dental cleaning, "ZQX-12") matches its total → "This appears to be: Cleaning the teeth under anesthesia…", "ZQX-12" flagged with a question → AI offered only after consent → your own question saved → summary PDF → two clinics compared with "only on some" rows and the notice.
- **Free plan:** ZIP "0213" refused in plain English → 02139 finds the verified test listing with the notice and GeoNames credit → report a problem → save and track → checklist, status, follow-up date → the follow-up appears on the calendar → the editor page shows "We couldn't find that page" to a normal user and the API answers 404.
- **API:** another household's categories, pets, documents and estimates are refused; caregivers without money permissions see nothing (not even renewals on the calendar); unverified listings never appear; AI replies saying "unnecessary"/"skip it" are dropped and counted; only unknown line wording is sent to AI.
- **Phone app:** TypeScript passes; iOS and Android bundles build; new deep links unit-tested.

## 3. What was tested

| Suite | Count | New in Phase 6 |
|---|---|---|
| Database security (pgTAP) | 255 (was 205) | 50 tests: plan gates, money permissions per pet and for shared costs, categories, document links per pet, insurance, claims, estimates, comparisons (2–4, same pet), directory visibility (unverified never readable), problem reports, applications, forecasts, audit |
| Shared logic (unit) | 116 (was 62) | money formatting/parsing, forecast maths, charge classification, glossary, safety filter (fraud, unnecessary, guarantees, payment plans, delaying care, equivalence, diagnosis), totals check, look-alike lines, estimate vs invoice, comparisons, question generator |
| Design tokens (unit) | 28 | — (chart colors validated separately with the color-blindness checker) |
| Mobile (unit) | 4 (was 3) | money deep links |
| API integration | 116 (was 104) | 12 tests: **T-FIN-01…08** (add expense incl. plan/permissions/future dates; update/delete/search/filter/sort/custom categories; totals by month/category/pet with estimates excluded, CSV, PDF; insurance with renewal reminder and calendar; Claim Pack with PDF + image pages and wrong-pet refusal; estimate from a confirmed document, glossary and AI with safety filter, estimate vs invoice; comparison and questions; Assistance Finder by ZIP and applications on the Free plan) · Ready to add · out-of-pocket · forecast · directory editing with password re-check |
| Website end-to-end (Playwright) | 82 (41 desktop + 41 phone-size; was 76) | 3 new journeys above, each on desktop and phone; accessibility checks (axe, WCAG 2.1 AA) on 9 new pages |

## 4. Test results
**All 601 automated tests pass** (255 + 116 + 28 + 4 + 116 + 82). Formatting, type checks and lint are clean on web, mobile and shared code.

Bugs found by the tests and fixed:
- "Pre-anesthetic blood panel" was sorted as anesthesia instead of lab work.
- Comparison questions only looked at the first three gaps, so "Is anesthesia included in the surgery price?" was missed.
- Setting a follow-up date for the first time didn't turn the reminder on.
- The verify action returned the listing without the verifier's name.
- Opening an invoice in Vet Bill Rescue used it up, so it disappeared from the Wallet's "Ready to add" (D-077).
- Future estimated costs were invisible on the Wallet overview (now "Coming up").
- A definition list on the application page broke screen-reader structure (caught by axe).
- Phone-width question fields cut off long questions (they now grow with the text).

## 5. What remains incomplete (honestly)
- **The assistance directory needs a person to verify it.** Users see no listings until someone checks the 43 candidates on `/admin/assistance` against each organization's site. No low-cost clinic or local listings were researched yet (the kinds are supported). To make yourself an editor, run in the Supabase SQL editor: `insert into public.app_admins (user_id, role) values ('<your user id>', 'directory_editor');`
- **Not run on a real phone.** The phone screens are bundled and type-checked only; date pickers, the Share sheet and PDF sharing are untested on a device.
- **AI on real bills is not measured.** The extraction and the optional AI explanations were tested against a stand-in. Real accuracy needs your OpenAI key with a spending cap and a few anonymized sample bills.
- **Payment terms on bills are typed in by you**, not read automatically.
- **Admin MFA** for directory editors comes with the Phase 10 security pass (today: password re-check for every change).
- **ZIP data** is GeoNames (free, credited). Swapping in Census ZCTA data later is possible.
- Plans can't be bought yet (Phase 8) — use the SQL line at the top.

## 6. Known bugs
None known at hand-over.

## 7. Accounts / credentials needed from you
| For | What | Cost | Steps |
|---|---|---|---|
| Listings users can see | Make yourself (or a helper) a directory editor with the SQL line above, then verify each listing on `/admin/assistance` | Free (your time) | Open each source link, check name, contact, eligibility and that it's still open, press "Verified — show it" |
| Trying Wallet / insurance now | Set your development household to Plus or Family with the SQL line at the top | Free | — |
| AI explanations of unusual bill lines | The OpenAI key from Phase 3 (with a monthly cap) and AI consent in Privacy settings | A fraction of a cent per bill | SERVICES_AND_COSTS Step 3 |
| *(optional, not used)* Google Places for nearby clinics (D-010 option b) | Only if you want it — tell me first | Paid per search | — |

Never paste secret keys into this chat. I'll say exactly which file and line they go in.

## 8. Expected cost
- Development right now: **$0.** Nothing paid was used; PDFs are made on our own server; ZIP data is free.
- When you switch things on: the optional AI explanation uses one AI message per bill (only for lines the glossary doesn't know). No new paid service.

## 9. Next milestone — Phase 7: reports and additional features
- Vet Visit Prep (M13): a pre-appointment summary you choose sections for, edit, preview and download.
- Pet Health Passport (M14) with share links, and the Emergency Pet Card (PDF/PNG, available offline).
- Life-stage checklists (M20), Smart Search across everything (M21) and the Lost Pet pack (M23).
- Data export as a ZIP (M26-25) and help-center content.

Phase 7 needs nothing new from you to build.

---

## Follow-up (2026-11-30): Phase 6 leftovers done

- **Payment terms and "not included" are now read from bills.** Document reading asks for them word for word; after you confirm them in review they fill the estimate automatically (tested with the AI stand-in).
- **Every phone screen opened in a phone-size browser.** The app was built for the browser and a new test (`bash apps/web/e2e/mobile-app-smoke.sh`) signs in through the app's own sign-in screen, opens all 17 Pet Wallet / Vet Bill Rescue screens, searches the Assistance Finder and adds an expense — no crashes or errors. Two web-only problems were fixed on the way (notifications and session storage in the browser build). This still isn't a real iPhone/Android: native date pickers, the Share sheet and push notifications need a device. One thing noticed: opening a deep link while the app is still starting lands on Home first.
- **All 43 assistance listings re-checked against their own websites.** The 11 funds and payment options were re-read (RedRover's weekly window and amounts, Pets of the Homeless' contact details, Live Like Roo's application form, Tripawds' phone, Scratch Pay's down payment and interest offer). 29 teaching hospitals now point at **the hospital's own page** instead of the AVMA list. **3 were retired** because they have no public small-animal hospital (University of Arizona and Texas Tech teach through partner clinics; Lincoln Memorial has no full-service public hospital). All of it is in each listing's notes on `/admin/assistance`; **users still see none until you press "Verified — show it"** — opening each source link takes about a minute per listing.
