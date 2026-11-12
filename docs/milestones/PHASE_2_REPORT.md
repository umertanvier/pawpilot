# Phase 2 — Pet management · Milestone report

**Date:** 2026-11-12 · **Status:** built and tested locally on the website, API and database. The phone app screens are built and compile for iPhone and Android but haven't been opened on a real phone yet. Waiting on your review before Phase 3.

New decisions made during this phase are logged in `DECISIONS.md` as D-033 to D-039. They are all reversible.

---

## 1. What was implemented

**Database (1 new migration, 9 in total)**
- **`contacts`** holds the household's vets and other contacts: vet clinic, emergency vet, pharmacy, groomer, insurer, emergency person and other. Each contact can have a name, practice, phone, after-hours phone, email, website, address and notes.
- **Pets link to their vets:** every pet now points to a primary vet and an emergency vet. If a contact is deleted, the pet's vet simply shows "Not set". The database refuses to link a pet to a vet from another household.
- **`weight_measurements`** keeps each pet's weight history. Each weight is stored in the unit it was entered in.
- **Who can see what:**
  - Everyone in the household can read contacts. A sitter can read them only during their access window.
  - Owners and family can edit contacts.
  - Weights need health-viewing permission to read and record-editing permission to change.
- Every change is written to the audit log automatically.
- Adding the first pet ticks the "Add your first pet" onboarding step.

**API (14 new endpoints)**
- **Pets:** list (active, or include archived), create (with an optional starting weight), view, edit, archive, restore and delete.
  - Edits only change the fields you touched.
  - Delete is owner-only and requires the pet's name.
  - Restoring a pet respects the plan's pet limit.
- **Pet photo:** upload, view (thumbnail or large) and remove.
- **Profile photo:** upload, view and remove.
- **Weights:** add, list, edit and delete.
- **Contacts:** list, add, edit and delete.
- **Dashboard:** your pets, plus whether you can add another.
- **Privacy rules in the API:**
  - Allergies, conditions and other health notes are only sent to people allowed to see health information.
  - Insurance is only sent to people allowed to see insurance.
  - Each pet comes with a list of what you are allowed to do, so screens never show a button that would fail.
- **Photo uploads:**
  - The real file content is checked, so a PDF renamed to ".png" is rejected.
  - Every photo is re-encoded with location and camera details removed, and stored privately.
  - Photos are served only after a permission check.

**Website**
- **My Pets:** Active and Archived tabs, a clear message when the Free plan's one pet is used, and an empty state that tells you what to do.
- **Add / edit pet form** with every profile field:
  - Name, dog or cat, breed (with a suggestion list for each species, or type your own), sex and spayed/neutered status.
  - Date of birth, or an estimated age in years and months if you don't know it. Adoption date.
  - Current weight, color/markings, identifying features and microchip.
  - Allergies, sensitivities and medical conditions (as tags), and special care notes.
  - Primary vet and emergency vet: pick from your list or add a new one without leaving the form.
  - Insurance provider and your own notes.
- **Pet profile page:**
  - Photo, with change and remove.
  - Quick facts: sex, age and latest weight.
  - About section and vets with phone numbers.
  - Health notes, labeled "Entered by your household. Not verified by a vet."
  - Weight history with a trend chart, plus add and delete.
  - Edit, archive or restore, and delete permanently.
- **Vets and contacts** page for adding, editing and deleting contacts.
- **Dashboard:** pet cards (photo, breed, age, weight, vet) and quick actions ("Add pet" only when you can, plus "Vets and contacts"). The onboarding "Add your first pet" step now has a working button.
- **Settings → Profile:** add, change or remove your profile photo.

**iPhone & Android app**
- A new **My Pets** tab with the same Active/Archived filter and plan message.
- **Add pet** and **Edit pet** screens with all the same fields. They use native date pickers, choice chips and tag inputs, and let you add a vet straight from the form.
- **Pet screen:**
  - Take a photo with the camera or choose one from your library.
  - Vet phone numbers you can tap to call.
  - Health notes and weight history with add and delete.
  - Archive or restore, and delete with type-the-name confirmation.
- **Vets and contacts:** a list, and an add/edit screen with delete.
- **Home** shows your pet cards and "Add a pet". Onboarding's "Add your first pet" step is live.
- **Profile** has a profile photo (camera or library).
- Camera and photo-library permission messages are written in plain English. The microphone permission is removed because the app never records audio.

## 2. What works (verified here)
- **On the website, with a real database and security rules:**
  - Add a pet with a vet created inline, then see it on the profile.
  - Upload a photo and see it displayed. The server re-encoded it and removed location details.
  - Add a weight, then edit just one field and confirm nothing else changed.
  - The Free-plan limit message appears.
  - Archive, restore, and delete with the typed name.
- **Another household can't see your pet.** Typing your pet's web address shows "We couldn't find that page", and the pet's data and photo both return "not found".
- **Profile photo:** upload, show, replace (the old files are deleted) and remove all work.
- **Phone app:** the iPhone and Android bundles build, TypeScript passes, and the native permission strings are confirmed in the app configuration.

## 3. What was tested

| Suite | Count | New in Phase 2 |
|---|---|---|
| Database security (pgTAP) | 93 (was 69) | 24 tests for contacts and weights:<ul><li>households can't read or edit each other's contacts or weights</li><li>view-only members and sitters can't edit</li><li>sitters see contacts only inside their window</li><li>health permission is needed to see weights</li><li>a weight can't be filed under another household</li><li>weight impossible values rejected</li><li>deleting a vet un-links it from pets</li><li>onboarding step ticks on first pet</li></ul> |
| Shared logic (unit) | 33 (was 19) | Pet form rules, "clear vs. leave unchanged" edits, estimated age, age wording, lb↔kg conversion, US date format, contact phone/email/website rules |
| Design tokens (unit) | 28 | — |
| API integration | 40 (was 22) | 18 tests:<ul><li>pet create/edit/archive/restore/delete</li><li>plan limit on create and restore</li><li>a view-only member sees the pet but not its health details, and can't edit, archive or delete</li><li>photo re-encoding with GPS removed and a 256 px thumbnail</li><li>fake images rejected; photos never served to another household</li><li>weights add/list/edit/delete</li><li>contacts and vet linking, and another household's vet is refused</li><li>dashboard</li><li>profile photo upload/replace/remove</li></ul> |
| Website end-to-end (Playwright) | 60 (30 desktop + 30 phone-size; was 50) | <ul><li>Accounts journeys run against a stand-in for Supabase sign-in and storage: sign up, verify by email, sign in, wrong password, unverified account, forgot/reset password, profile and privacy save, profile photo, account deletion with "confirm it's you" and "Keep my account".</li><li>The full pet journey.</li><li>The cross-household block.</li><li>Accessibility checks on the pet form, pet profile, account and profile pages.</li></ul> |
| Mobile | compile check | iOS + Android bundles build; TypeScript passes |

## 4. Test results
**All 254 automated tests pass** (93 + 33 + 28 + 40 + 60). Formatting, type checks and lint are clean across all packages.

Bugs found by the tests and fixed during this phase:
- Saving an edit wiped fields that weren't on the screen.
- Creating a pet failed under the security rules, because the server asked to read the pet back before the household was linked.
- Dates came back shifted by a time zone.
- The hidden photo-file picker had no label for screen readers.
- The weight form was cramped on phones, and the desktop sidebar drifted down the page.

## 5. What remains incomplete (honestly)
- **Nothing has run against a real Supabase project yet.** End-to-end sign-in and photo storage were tested against a small stand-in that I wrote, which speaks Supabase's protocol and lives only in the test folder. Real Supabase must still be checked once your project exists.
- **The phone app hasn't been opened on a phone or simulator.** It compiles, but camera and photo picking, tap-to-call and the native date picker need a real run (a development build on your phone; see §7).
- **Error monitoring (Sentry)** is still not added. It needs your Sentry account, so it's now marked *Blocked*.
- **Insurance policy details** (policy number, coverage and so on) come with Pet Wallet in Phase 6. The insurance provider name is saved now.
- **Per-pet sections still to come:** documents (Phase 3); health timeline, medications, vaccines and appointments (Phase 4); caregivers (Phase 5); expenses (Phase 6). The pet page is ready to hold them, and none are shown as fake or empty placeholders.
- **Leftover private files** when an account is purged will be cleaned up by the storage clean-up job, which arrives with background jobs in Phase 3.
- The pet and contact lists include every household you belong to. Today that is always one household (D-039), and the household switcher comes in Phase 5.

## 6. Known bugs
None known.

## 7. Accounts / credentials needed from you
These are the same as after Phase 1, still in this order:
1. **GitHub** (free): a private repository `pawpilot`, connected to Claude, so the code lives there and the automatic checks run.
2. **Supabase** (free): project `pawpilot-dev`, region East US. Steps are in `SERVICES_AND_COSTS.md` §4 step 2. There is now **one extra migration** (`20261112000900_contacts_weights.sql`), and storage buckets are created by migration 0008.
3. **Expo** (free): for a development build on your phone, so we can test the camera, photo picking and tap-to-call for real.
4. **Sentry** (free tier): for error monitoring.

Never paste keys into this chat. When we connect things, you'll put them into a file on your own computer, and I'll walk you through it click by click.

## 8. Expected cost
**$0 so far.** Nothing has been bought or deployed publicly.

Phase 3 needs an **OpenAI account with a hard monthly budget** (I suggest $10/month during development). I'll ask for your approval before anything that costs money.

## 9. Next milestone — Phase 3: Documents & AI
- Upload vet paperwork, including multi-page scans with the phone camera, with progress and duplicate detection.
- The Care Inbox: search, filter, preview, rename, categorize, archive and delete.
- AI reading of documents, with a side-by-side review screen. Nothing becomes a record until you confirm it.
- AI usage limits and a spending cut-off.
- The AI Paperwork Assistant, which answers with citations from your documents and includes safety checks.

Before Phase 3 I'll need your OK on the OpenAI budget, and ideally a few sample documents with names, addresses and card numbers removed.
