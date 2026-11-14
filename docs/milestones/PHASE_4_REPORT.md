# Phase 4 — Health & care · Milestone report

**Date:** 2026-11-14

**Status:** built and tested on the website, API and database. Phone notifications and email were tested against local stand-ins that speak Expo's and Resend's real API formats. The iPhone and Android screens are built, type-checked and bundled, but have not been opened on a phone yet.

**What's needed before reminders reach a real phone or inbox:**
- A free Expo project (plus Apple Developer $99/yr for iPhone, a free Firebase project for Android). Click-by-click steps are in `SERVICES_AND_COSTS.md`, Step 6.
- A Resend account and a domain you own for email (Step 7). Without it, email reminders are simply not offered — nothing else changes.
- The once-a-minute scheduler call on the real server (same one Phase 3 needed).

New decisions from this phase are logged in `DECISIONS.md` as D-052 to D-063. All of them can be reversed.

---

## 1. What was implemented

### Database (1 new migration, 11 in total)
14 new tables: `health_records` (+ `health_record_revisions`), `medications`, `medication_schedules`, `medication_logs`, `refill_events`, `vaccinations`, `preventive_care`, `appointments`, `calendar_events`, `calendar_feeds`, `reminders`, `reminder_occurrences`, `notifications`, `push_tokens`, `notification_deliveries`, `user_notification_preferences`.
- Every table has row-level security: reading health data needs the "view health" permission on that pet; writing needs "edit records"; logging a dose needs "complete tasks". Notifications, phones, preferences and calendar links are private to each person. Delivery records can't be read by apps at all.
- Rules the database itself enforces: a vaccination due date must say where it came from; a dose can be logged once per reminder moment; one notification per person per reminder stage; quiet hours need both a start and an end.
- Triggers: every change to a health record is kept as a revision; changing the household time zone moves every reminder with it; changing a schedule rebuilds its upcoming moments; audit trail on all health tables.

### Scheduling engine (shared code, used by server and apps)
- Repeats: daily / weekly (chosen days) / monthly / yearly, every N, with an optional end date. Stored as standard calendar rules (RRULE).
- Daylight-saving safe: "8:00 AM" stays 8:00 AM all year. A time that doesn't exist on the spring-forward night happens an hour later; one that happens twice in November fires once. Monthly on the 31st lands on the last day of shorter months.
- Quiet-hour math that crosses midnight.

### Health timeline (website + phone)
One list per pet, newest first: health records, vaccinations, medications, weights and attended vet visits. Each entry shows **where it came from** ("Entered by your household" / "From a document you confirmed") and links to the document. Filters by type, source, date and search. Records keep an edit history you can open. Export the (filtered) list as PDF or CSV (spreadsheet formulas neutralized).

### Medications
- Dose and frequency are stored **exactly as written** on the label and are required; PawPilot never converts or calculates anything (D-057/M07-29).
- Optional dose schedule: several times a day, repeat pattern, first dose date, reminders on/off, "remind me before".
- Logging: **Given / Skipped** from the medication page, the calendar, the dashboard's Today card, the notification itself, and (once phones are set up) straight from the phone notification's buttons. Logging twice is refused; undo works; extra unscheduled doses can be logged; logs can't be in the future.
- The reminder's status and the dose log are **separate**. A dose nobody logged becomes "Not logged" after 60 minutes — never "missed" or "not given" — and each person gets one follow-up ("Nobody has logged this dose yet") after the delay they choose.
- Dose history: scheduled vs logged, who logged it, and whether the phone alert was delivered (from Expo receipts). CSV export.
- Refills: quantity, refills left (counts down), "needed by" date with a reminder N days before.
- Stop (discontinued / course finished, with a note) keeps the history and stops reminders; Restart resumes.
- Prescribing vet (from your contacts) and prescription document link.

### Vaccinations and preventive care
- Vaccinations with clinic, lot number, notes, certificate link. **Next due date only from you or a confirmed document** (database rule); reminder 0 / 1 / 2 weeks / 1 month before.
- Preventive care (flea, tick, heartworm, grooming, dental, checkup, custom): product, repeat pattern you choose, time of day, "remind me before", attachment. Mark done / skip; history; pause and resume; overdue and due-soon states.

### Appointments and calendar
- Appointments (vet, grooming, training, boarding, other): date, time, length, provider, location, reason, notes, reminders (default 1 day and 2 hours before). Mark as attended / cancel / reschedule.
- Calendar with **day, week and month** views, filters by pet, type and done-status, in the household's time zone. Everything on one calendar: appointments, doses, preventive care, vaccination due dates, refill dates and custom events.
- Custom reminders/events (for a pet or the whole household), all-day or timed, repeating. Editing or cancelling a repeating event asks **only this one / this and following / all** (D-060).
- Dashboard "Today" card (web and phone) with one-tap Given/Done/Skip, plus quick actions.
- **Private calendar link** for Google/Apple/Outlook Calendar: a secret link per person per household, shown once, revocable, showing only what that person may see (D-061).

### Reminders → notifications
- One engine for everything (D-053): moments are created ahead of time; the scheduler runs each stage ("1 day before", "2 hours before", "now", snoozes) exactly once per person; follow-ups for unlogged doses; nothing is sent for moments that passed before the schedule existed or more than 6 hours late after an outage.
- **Who gets it:** everyone in the household who can see that pet (health permission for health reminders), honouring each person's own preferences.
- **In-app notification center** (web bell with unread count + page; phone screen): act on a reminder right there (Given / Done / Skip / 15 min), mark read/unread, archive, "show older".
- **Phone push** through Expo (D-055): batches of 100, tickets → receipts, "delivered" shown in dose history, phones that uninstalled the app switched off automatically; Android channels (medication = high importance); "Given" and "Remind me in 15 min" buttons on dose notifications; tapping opens the right screen. The app registers quietly when permission already exists and never prompts without a tap in Settings.
- **Email** through Resend (D-056) with an idempotency key, only for categories you turn on.
- **Settings → Notifications** (web and phone): phone/email per category (important account alerts can't be fully off), quiet hours with medication bypass, follow-up delay, your phones (remove), calendar link (make / turn off).
- Document reading now sends a "Ready to review" (or "We couldn't read …") notification to the uploader.

### Ready to add (Phase 3 → 4 hand-over, D-048/D-059)
Medications, vaccinations, treatments, follow-ups, lab results and conditions you confirmed from documents wait on the pet's Health page, pre-filled and editable. Pressing Add creates the real record labeled "From a document you confirmed" (a document's due date keeps that label; if you change it, it becomes yours). The document page now links there instead of saying "next update".

### Everywhere else
- Web menu: Health and Calendar; notification bell. Phone tabs: Home · My Pets · Calendar · Inbox · Settings (Assistant moved to a screen off Home — D-063).
- Onboarding step "Set up basic reminders" is live and completes itself when your first reminder exists.
- `/me` now returns each household's time zone; pet permissions now include "complete tasks".

## 2. What works (verified here)
Run against a real local PostgreSQL with all security rules, and stand-ins for Expo push and Resend that record what would have been sent.

- **Medication journey (desktop and phone-size browser):** add Apoquel with a verbatim dose and two daily times → the dose appears → press Given → dose history shows it → export CSV → Stop medication → Restart.
- **Calendar & notifications journey:** register a phone → add a repeating "Ear drops" reminder due now and an appointment tomorrow → trigger the scheduler → one push and one email were "sent", running it again sends nothing → the bell shows 1 unread → press Done from the notification → edit only tomorrow's occurrence (the day after is unchanged) → quiet hours → make a calendar link → the .ics contains the appointment → turn it off → the link is dead.
- **Vaccinations & timeline journey:** add Rabies with a due date you entered → add an observation → edit it → the edit history shows the old title → search → PDF and CSV export.
- **Ready to add journey (extends Phase 3's):** confirm a vaccination from a PDF → it appears pre-filled → Add → labeled "From a document you confirmed" with the document's due date.
- **Daylight saving:** 2:30 AM on Mar 8 2026 (New York) runs at 3:30 AM; 1:30 AM on Nov 1 fires once; 8:00 AM doses stay at 8:00 AM across both changes; changing the household to Los Angeles keeps 8:00 AM.
- **Permissions:** a caregiver without health access sees no medications, gets no health reminders and can't log doses; one with "complete tasks" can log but not edit; strangers get "not found" everywhere; the calendar link shows only what its owner may see.
- **Phone app:** TypeScript passes; iOS and Android bundles build.

## 3. What was tested

| Suite | Count | New in Phase 4 |
|---|---|---|
| Database security (pgTAP) | 161 (was 125) | 36 tests: health permissions per role; dose logs only as yourself and only with "complete tasks"; vaccination due-date provenance rule; occurrence/notification/delivery tables out of reach; private preferences, phones and calendar links; audit trail; time-zone trigger |
| Shared logic (unit) | 62 (was 46) | 16 tests: DST March/November for New York, Phoenix, LA, Honolulu; gap and overlap; twice-daily across both changes; weekly/biweekly/monthly clamping; end date and count; RRULE round-trip; quiet hours across midnight; schema rules |
| Design tokens (unit) | 28 | — |
| Mobile (unit) | 1 | notification links → app screens |
| API integration | 92 (was 62) | 30 tests: **T-MED-01…08** (verbatim dose, multiple times at local time across DST, log/duplicate/undo, "Not logged" + single follow-up + separate statuses, stop/restart, refills, permissions, CSV export) · **T-CAL-01…09** (one calendar, spring forward, fall back, this/following/all edits, cancel, time-zone change, range/filter/permissions) · notifications (stages once + cron secret, quiet hours + medication bypass, handled-during-quiet-hours dropped, push receipts + uninstalled phone, email + preferences, notification center, snooze, no late alerts, phone moves between accounts, private calendar link) · health timeline, vaccination provenance, ready to add |
| Website end-to-end (Playwright) | 70 (35 desktop + 35 phone-size; was 64) | 3 new journeys above + the extended document journey; accessibility checks (axe, WCAG 2.1 AA) on every new page |

## 4. Test results
**All 414 automated tests pass** (161 + 62 + 28 + 1 + 92 + 70). Formatting, type checks and lint are clean on web, mobile and shared code.

Bugs found by the tests and fixed:
- The schedule-change trigger deleted moments that had already been announced, so a reminder could fire twice after an edit. It now leaves announced moments alone.
- Changing the household time zone didn't rebuild future moments in the new zone.
- Zod 4 applies defaults inside partial updates, which would have reset "remind me" settings on every edit. Update schemas now carry no defaults.
- The preventive-care "next due" picked the wrong date when something was overdue.
- Calendar items for medications showed the reminder's title rather than the medication name.
- Closing a dialog from the page fired its "closed by the person" handler, which cancelled the save flow.
- The dose-history table and settings table pushed phone pages wider than the screen.
- Household-wide events could be created by caregivers; now owner/family only.

## 5. What remains incomplete (honestly)
- **Not run on a real phone.** The phone screens are bundled and type-checked only. Push registration can't be exercised until your Expo project exists (Step 6); notification buttons and deep links are therefore untested on a device.
- **Push and email were tested against stand-ins.** Real delivery to Apple/Google and real email need your accounts (Steps 6–7). The server code uses the real API formats.
- **The scheduler must run every minute in production** (Step 5/6d). Until then reminders only go out when that call happens.
- Linking a prescription/certificate/attachment to a record is on the website and API; the phone app shows the link but can't pick a document yet.
- "Reminder settings per plan" (SUB-12) is deliberately left for Phase 8; all reminder features are on every plan.
- The dashboard still lacks a separate "recent vet visits" card and caregiver activity (Phase 5).

## 6. Known bugs
None known at hand-over. (Two pre-existing tests were updated for the new `completeTasks` permission and `timezone` field.)

## 7. Accounts / credentials needed from you
| For | What | Cost | Steps |
|---|---|---|---|
| Phone reminders (both platforms) | Expo project → give me its Project ID (not secret) | Free | SERVICES_AND_COSTS §Step 6a |
| Android reminders | Firebase project; upload its service-account file to Expo yourself; give me `google-services.json` | Free | Step 6b |
| iPhone reminders | Apple Developer Program | **$99/year** — needs your approval | Step 6c |
| Email reminders | Resend account + a domain you own; put the key in `.env.local` yourself | Free tier | Step 7 |
| Reminders in production | Every-minute scheduler call with `CRON_SECRET` | Free (Supabase pg_cron) | Step 5 |

Never paste secret keys into this chat. I'll say exactly which file and line they go in.

## 8. Expected cost
- Development right now: **$0** (everything runs locally; nothing paid was used in this phase).
- When you switch things on: Apple Developer $99/year (iPhone only); Expo push, Firebase, Resend free tiers; OpenAI as set in Phase 3 (hard limit $10).

## 9. Next milestone — Phase 5: Household & caregivers
- Invite family, caregivers and sitters by email or link (expiry, revoke, resend); accept on web or phone.
- Roles and per-pet permission editor; remove members; transfer ownership.
- Care tasks (feeding, walking, custom…) with assignments, due dates, recurrence, instructions, notes and photo proof; completions; caregiver notifications and missed-task alerts.
- Responsibility matrix with unassigned/overlap highlighting.
- Sitter Mode: time-boxed access to chosen pets and sections, sitter instructions, sitter screens, automatic expiry, instant revoke.
- Handover report (edit, preview, PDF, expiring share link) and the activity feed.

Phase 5 needs email to send invitations (Resend + domain, Step 7); until then invitations work as copyable links. Nothing else costs money.
