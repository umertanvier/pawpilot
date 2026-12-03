# Phase 7 — Reports, emergency card, checklists, search and data export · Milestone report

**Date:** 2026-12-01

**Status:** built and tested on the website, API and database. The phone screens are built, type-checked, bundled for iOS and Android, and opened one by one in a phone-size browser from the app's web build — including the Emergency Pet Card with the connection switched off. They have **not** been run on a real iPhone or Android phone.

**Two things to know before you try it:**
- Your development household is on the **Free plan**. The Emergency Pet Card, Lost Pet pack, checklists, keyword search and Download my data work there. For Vet Visit Prep, the passport PDF/links and searching in everyday words, switch to Plus in the Supabase SQL editor: `update public.subscriptions set plan_code = 'plus' where household_id = '<your household id>';` (the id is on Settings → Household). Real plan purchases arrive in Phase 8.
- **Everything in this phase is private until you act.** Reports are built on the spot from your records; nothing leaves PawPilot until you download a file or make a share link, and every link expires, can have a passcode and can be turned off.

New decisions from this phase are logged in `DECISIONS.md` as D-081 to D-090. All of them can be reversed.

---

## 1. What was implemented

### Database (2 new migrations, 18 in total)
6 new tables: `vet_visit_preps`, `health_passports`, `emergency_cards`, `lost_pet_packs`, `life_stage_checklists`, `checklist_items`; share links can now carry a list of documents; reminders can come from checklist items (new notification category "Checklist reminders").
- **Rules the database itself enforces:** Vet Visit Prep needs Plus or Family; a summary or passport can only include documents of that same pet and household, and only that pet's appointments; at most 4 emergency contacts; one checklist per life stage per pet; someone who can only "log care" can tick an item or add a note but not rename, hide or move it.
- **Row-level security** for every new table: Vet Visit Prep and the passport need "see health details"; the emergency card, lost-pet pack and checklists are readable by anyone who can see the pet; changes need "add and edit records".

### Vet Visit Prep (M13) — website and phone
Start a summary for an upcoming vet appointment (or none). It fills itself from live records: pet profile, medical history, current medications, allergies, recent records, previous visits, documents and weight. You add **what you've noticed** and **questions for the vet**, untick sections, remove single lines (and put them back), add your own note to any section, choose documents to bring, preview, download a **PDF**, or **send the clinic a private link**. The notice "not a medical record" is on every copy. Plus and Family.

### Pet Health Passport (M14)
Photo, name, species and breed, profile, emergency contacts, vet clinic, allergies, current medications, vaccination records with next due dates, important health information and your own notes — you choose the sections and the supporting documents. Free to view; the **PDF and share links** are on Plus/Family. Links: 1–90 days, optional passcode, "let them download the PDF and the chosen documents" on or off, a count of how often each was opened, and **Turn off** at any time.

### Emergency Pet Card (M15)
Photo, name, species/breed, markings, microchip, allergies and conditions, current medications, important notes, emergency vet and regular vet with phone numbers, the owner and up to 4 emergency contacts, and "information last updated". You choose whether allergies, medications and your phone number appear. **Everyone caring for the pet can open it** (sitters too, during their visit). Download as a **PDF** or a **phone-sized image**. In the phone app the card is **saved on the phone each time it opens**, and with no connection it shows that copy and when it was saved. The dashboard (web and phone) has an **"In an emergency"** strip with each pet's card and a call button for the emergency vet.

### Lost Pet pack (M23)
Last seen, how to recognize them, and switches for your phone (on), email (off), emergency contacts, the microchip number and another contact. A **printable flyer** with a large photo, and a **public link** to post — which asks for your password first and warns what it shows. "PawPilot doesn't track pets' locations" plus what to do next (microchip registry, shelters, animal control). Health details never appear. Free.

### Life-stage checklists (M20)
Six templates — puppy, adult dog, senior dog, kitten, adult cat, senior cat — suggested from the pet's age. Tick items off (with who and when), add notes, **set a one-time reminder** (it shows on the calendar and is retired once the item is done), hide what doesn't apply, add your own items, see progress. Every checklist says it's organizing help, not medical advice; templates never name a vaccine, dose or schedule.

### Smart Search (M21)
One search across pets, documents (title, file name, tags, kind and the text inside), health records, medications, vaccinations, appointments, expenses, insurance claims, care tasks and notes — with filters for pet, kind of document, dates and where to look, and a preview line for each result. **Every query runs with your own permissions**, so a caregiver never finds what they can't open. On Plus/Family, **"Understand everyday words"**: "the invoice from Biscuit's last vet visit" becomes *For Biscuit · Kind of document: invoices · Only the most recent one* — shown on screen so you can see how it was understood. This is done without AI; meaning search inside documents is added only if you've turned on AI reading.

### Download my data (M26-25) and shared links (M26-28)
Settings → Privacy now has **Shared links** (every active link, with Turn off) and **Download my data**: a ZIP with a README, one spreadsheet (CSV) and one JSON file for every kind of record, your documents and your pets' photos. It asks for your password first, contains only what you can see, and never includes security secrets.

### Help center (M26-30)
Public `/help` with 8 short articles (getting started, documents and AI, reminders, family and sitters, money, reports and sharing, if your pet is lost, privacy and data), linked from the website footer, Help and support, and the phone app's Help screen.

### Also changed
- The share page now shows every kind of report and lets visitors download attached documents when allowed; handover links work as before.
- Navigation gained **Search** (web sidebar, phone header and Home). Each pet page has **Reports and checklists**.
- Checklist reminders open the checklist from notifications and the calendar; phone deep links cover all new screens.
- An old end-to-end test locator was made exact after the new emergency button added a second "Biscuit" link on the dashboard.

## 2. What works (verified here)
Run against a real local PostgreSQL with all security rules and a production build of the website in desktop and phone-size browsers.

- **Website journey:** dashboard "In an emergency" → Biscuit's card → add Sam Lee (Neighbor) and a seizure note → preview shows the contact, "Allergy: Chicken" and "Phenobarbital — 30 mg, twice a day"; PDF and PNG download → Vet Visit Prep "Ear recheck" with an observation and a question → preview and PDF → passport with the September invoice, shared with passcode "woof1234" → opened signed out: passcode asked, then the passport with a Download button for the document → lost-pet details saved, "Make a link to post" asks for the password, then the link is ready → adult-dog checklist, one tick shows "1 of 10 done" → search "the invoice from Biscuit's last vet visit" returns exactly the September invoice → Settings → Privacy lists both links and downloads `pawpilot-data-YYYY-MM-DD.zip` → the public help center opens signed out. No serious accessibility issues on any of these pages (axe).
- **Phone app (web build, phone size):** the dashboard emergency strip, emergency card, passport, Vet Visit Prep list and editor, lost pet, checklists (start one, tick an item), search, privacy, help and a help article open without errors; **with the network turned off the emergency card still opens** and says it's showing the saved copy.
- **API:** another household gets nothing (preps, passports, cards, checklists, search results, share-link turn-off); a caregiver without health access can't open a summary or passport but does see the card the owner made; a caregiver can tick but not hide or add checklist items; the Lost Pet link refuses without a fresh password; expired and turned-off links show "no longer available"; deleting a summary turns its links off; document downloads from a link only work for listed documents with the right passcode and downloads on.

## 3. What was tested
- **T-EXP-01** Vet Visit Prep (plan gate, live content, edits, removed lines, foreign documents refused, PDF, permissions, frozen link).
- **T-EXP-02** Passport (free view, Plus PDF/link, passcode, document downloads on/off, access counts, audit entry without the token).
- **T-EXP-03** Emergency card (contents, caregiver view, edit rights, hiding sections and the phone, PDF, PNG).
- **T-EXP-04** Handover links through the generalized share page and PDF.
- **T-EXP-05** Lost Pet pack (defaults, switches, flyer, re-authentication).
- **T-EXP-06** expiry and the 90-day limit · **T-EXP-07** revocation, other households, deleting a summary.
- **Search authorization:** owner vs caregiver without health/document/expense access vs another household; everyday-words search on Free (402) and Plus.
- **Export completeness:** every table a signed-in person can read is in the ZIP (JSON + CSV) or on the documented "left out" list; no token, token hash or passcode hash anywhere; documents and photos included; a caregiver's export holds only what they may see, with health fields blank.
- **Checklists:** templates by species, duplicates, ticking/hiding/notes/custom items, reminders created and retired, permissions.
- **Database (pgTAP, 29 new checks):** plan gate, document and appointment ownership, health permission, card/pack read vs write, checklist rules, reminder source, share-link documents.
- **Unit:** everyday-words parser (both examples from the spec), templates free of doses/schedules, age → life stage, help articles; card image and PDFs render; phone deep links.

## 4. Test results
| Suite | Result |
|---|---|
| Shared unit tests | 124 passed |
| Website API integration tests (incl. 14 new for Phase 7) | 130 passed |
| Phone app unit tests (incl. new deep links) | 5 passed |
| Database security tests (pgTAP) | 284 passed (29 new) |
| Website end-to-end (desktop + phone size, incl. the new Phase 7 journey) | 84 run: 82 passed, 2 fixed and re-run (see note) |
| Phone app screens in a phone-size browser (Phase 6 + Phase 7, incl. offline card) | 2 passed |
| TypeScript, lint and formatting (all packages) | clean |
| Design tokens (contrast) | 28 passed |
| iOS and Android bundles | both built (8 MB / 8.4 MB) |

Note: the full website suite ran 84 tests; 2 failed only because an old test looked for "a link containing Biscuit" on the dashboard and now found two (the new emergency button). The locator was made exact and those tests pass.

## 5. What remains incomplete (honestly)
- **Not run on a real phone.** The phone screens were opened in a phone-size browser; the native share sheet (saving the card image or PDF), native date pickers and the offline copy in the app's private storage need a real iPhone/Android check (Phase 9).
- **Removing single lines from a Vet Visit Prep is website-only.** On the phone you can write observations and questions and untick whole sections; for single lines the phone points you to the website.
- **Meaning search inside documents** needs AI reading on and documents indexed (Phase 3). Without it, everyday-words search still understands pet names, months, kinds of document and "last".
- **"Documents uploaded in September"** uses each document's own date when it has one, otherwise the upload date.
- **Very large exports:** documents beyond 300 MB in one ZIP are listed in the README instead of included (download those one by one). A background export job can come later if needed.
- **Universal links** (a share link opening straight in the app) still wait for the production domain (Phase 11, D-071).
- Plans can't be bought yet (Phase 8) — use the SQL line at the top.

## 6. Known bugs
None known at hand-over. (Carried over from Phase 6: opening a deep link while the phone app is still starting lands on Home first.)

## 7. Accounts / credentials needed from you
| For | What | Cost | Steps |
|---|---|---|---|
| Trying Plus features now | Set your development household to Plus with the SQL line at the top | Free | — |
| Meaning search inside documents | The OpenAI key from Phase 3 (with a monthly cap) and AI reading turned on in Privacy | A fraction of a cent per search | SERVICES_AND_COSTS Step 3 |
| Nothing else | — | — | — |

Never paste secret keys into this chat. I'll say exactly which file and line they go in.

## 8. Expected cost
- Development right now: **$0.** PDFs, card images and ZIPs are made on our own server; no paid service was added. The bundled font is free (licence included).
- When you switch things on: meaning search inside documents uses one small AI request per everyday-words search, and only if you turned AI reading on.

## 9. Next milestone — Phase 8: subscriptions and monetization
- Check the current Apple, Google and web-payment rules again, then set up RevenueCat products and entitlements.
- Phone paywall, purchase and restore; web checkout and customer portal (provider per D-006).
- Webhooks → plan sync; plan settings (upgrade, downgrade, cancel, renewal info); grace periods; read-only behavior after a downgrade; usage page.
- Decide which features become Plus-only (D-062, D-082).

**Phase 8 needs accounts from you** (App Store Connect agreements with tax and banking, Google Play payments profile, RevenueCat, and a web payment provider). I'll send click-by-click guides before we start, and I won't create anything paid without your approval.

---

## Follow-up (2026-12-03): Phase 7 leftovers done
- **Single lines in Vet Visit Prep can now be removed on the phone** (tap a line to remove it, tap again to put it back), the same as on the website.
- **Fixed the Phase 6 known bug:** a link that opens the app while it's still starting (or while signed out) now lands on its screen instead of Home. Verified by reloading the phone app's browser build on a deep screen.
