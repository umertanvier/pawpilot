# Phase 5 — Household & caregivers · Milestone report

**Date:** 2026-11-16

**Status:** built and tested on the website, API and database. Invitation emails were tested against a local stand-in that speaks Resend's real API format. The iPhone and Android screens are built, type-checked and bundled, but have not been opened on a phone yet.

**Two things to know before you try it:**
- Your development household is on the **Free plan**, which has one seat (just you). To invite anyone, put it on the Family plan for now: in the Supabase SQL editor run `update public.subscriptions set plan_code = 'family' where household_id = '<your household id>';` (the id is on Settings → Household). Real plan changes arrive with subscriptions in Phase 8. The website and app explain the limit instead of failing silently.
- Invitation **emails** need the Resend key and domain from Phase 4 (`SERVICES_AND_COSTS.md`, Step 7). Without it, every invitation still works: PawPilot shows you the private link to send yourself.

New decisions from this phase are logged in `DECISIONS.md` as D-064 to D-071. All of them can be reversed.

---

## 1. What was implemented

### Database (1 new migration, 12 in total)
7 new tables: `household_invitations`, `care_tasks`, `task_assignments`, `task_completions`, `sitter_instructions`, `care_handover_reports`, `share_links` (+ `share_link_accesses`), plus a `member_profiles` view (names and avatar flags of people in your household — never emails) and new columns on `sitter_access` (label, start/end notification stamps).
- Rules the database itself enforces: **seats per plan** (Free 1, Plus 2, Family 8 — pending invitations count), **Sitter Mode and task assignment need the Family plan**, one pending invitation per email per household, sitter invitations must carry a window (≤ 90 days), one completion per reminder moment, share links expire within 90 days, a transfer of ownership is one atomic function (`pp_transfer_ownership`).
- Row-level security: invitations are readable only by the owner and the person who sent them (and written only by the server); sitter instructions are written by owner/family and readable by the sitter only inside their window; care tasks follow the per-pet "view" permission, sitter-only tasks are visible to that sitter only, completions can be logged only as yourself with "complete tasks" on that pet; handover reports and share links are owner/family only; the audit trail records task completions with the pet and status.
- A sitter whose window hasn't opened (or has closed) can read the household's **name and time zone only** — nothing else — so the app can say "your access opens on …" (D-064).

### Invitations (website + phone)
- Invite by **email** with a role (family member / caregiver / pet sitter), which pets, an optional note, and an expiry of 1–14 days (7 by default). Sitter invitations carry the access window and what the sitter may see. The email goes through Resend; the private link is also shown with a Copy button (web) / Share sheet (phone).
- Links are **single-use and email-bound**: 32 random bytes, only the hash stored, accepted only by an account whose verified email matches. **Resend** makes a new link and kills the old one (max 5); **Cancel** kills it at once; **expired** links say so.
- **`/invite/<token>`** on the website works signed out: it shows who invited you, for which pets, as what role, with their note — and never any email addresses. Create a free account or sign in (the `next` parameter brings you back); the **welcome screen** (web and phone) shows waiting invitations first, with Accept / Decline, before offering to create a household of your own. The dashboard and phone Home show a "You've been invited" card too.
- The phone app also accepts a **pasted link** (Invitations screen); opening `/invite/…` straight into the app waits for the production domain (D-071).
- The person who invited you is notified when you accept or decline.

### People, roles and permissions
- **Family & Caregivers** on the website (menu item, UX-31) with People · Care tasks · Sitter Mode · Handover reports · Activity. On the phone: Home card and Settings row → Family & Caregivers.
- Members list with role pills, per-pet permission summary, sitter windows, and the seats used on your plan. Only the owner sees email addresses.
- **Change role** (family ↔ caregiver; permissions reset to that role's template — D-067), **per-pet permission editor** (pet × permission grid; "see this pet", health, log care, edit records, documents, invite; templates to start from; applies at once), **remove** (access ends immediately on every device; tasks assigned to them become unassigned; they are told), **leave** (non-owners), and **transfer ownership** (type TRANSFER + a fresh password check; the previous owner becomes a family member with full access; the new owner is notified).

### Care tasks
- Types: feeding, walking, medication, grooming, litter, enrichment, appointment, custom. For one pet or the whole household. Instructions, notes, start date, time or "any time that day", repeat pattern (the Phase 4 engine), end date, "remind before", photo proof required, reminders on/off, **assignees**.
- A task is a reminder (D-068): **only assignees** get the reminder (phone/email per their settings); it shows on the calendar as a "task" and in Today; nobody logging it within 60 minutes makes it "Not logged" and sends one follow-up to the assignees and the owner/family (**missed-task notifications**, M25-06). Assigning someone sends "You were assigned: …".
- **Mark done / Skip** with a note and an optional (or required) **photo** — from the task, the calendar, the Today card, the notification, or the sitter screen. Photos are re-encoded with location data removed, stored privately. **Undo**, recent history with who/when/for which moment, **pause/resume**, edit, delete.
- Filters: pet, "only mine", show paused. Deep link `/family/tasks?task=…` opens a task (used by notifications; the phone app maps it to its own screen).

### Responsibility matrix (M16)
Every recurring responsibility — care tasks, medications, preventive care, upcoming appointments — against every active member, with frequency, next due and status. Rows with **nobody assigned** are red, rows assigned to **more than one person** are amber, with counts at the top. Medications and preventive care show everyone who may log them (per-pet permissions). Web: Family › Care tasks › Matrix; phone: "Who does what".

### Sitter Mode (M10)
- A **sitter** joins through an invitation that carries their window; the owner can also open a new window for someone who already joined, change the end time, pets, label and what they see (health details, documents), write **instructions** (feeding, medication, routine and quirks, emergencies, house notes, how to reach you), add **sitter-only tasks**, and **end access now**.
- Access is checked **per request against the window** — before it starts and after it ends the sitter sees nothing (pgTAP tests for before / during / after / revoked). The scheduler tells the owner when a window starts and ends, and the sitter when it is ended early.
- **The sitter's screen** (web `/sitter`, phone opens on it): the owner's contact, the pets with photos, allergies and conditions, today's tasks with Done/Skip and notes, medications (when health is visible), the instructions, emergency and vet contacts with tap-to-call. Sitters get a focused menu (Sitter Mode · Calendar · Settings) and never see the household's people, documents or settings.
- Overlapping windows for the same sitter are refused; Sitter Mode needs the Family plan.

### Handover report (M18) and share links
- Pick the pets, the sections (pet profile, feeding, medications, daily schedule, health, emergency contacts, vet details, upcoming appointments, who does what, other notes), add your own words per section, optional validity dates, optionally include a sitter's instructions. **Preview** is built from live data each time; **PDF** download (pdf-lib, no external service).
- **Share**: a private link to a **frozen copy** (later edits don't leak — D-069), expiring in 3–90 days, optional **passcode** (hashed; 5 tries a minute), PDF download on/off, turn off any time; opens count and last-opened time are shown. The public page `/share/<token>` needs no account, asks for the passcode, says "no longer available" when expired or turned off, and is marked `noindex`. Phone: create the link and send it with the Share sheet.

### Activity feed (M22)
Who did what, when — in plain English ("completed a task for Biscuit", "invited …", "joined the household", "ended Jordan's sitter access") — filtered by kind, person, pet and date, with "show older". Each person sees only entries for pets they can see; the owner sees everything.

### Notifications
New categories wired through the Phase 4 engine and settings: caregiver task reminders, missed-task follow-ups, household invitations (accepted / declined / you were added / your access was removed / you are now the owner), sitter access (started / ended / ended early).

## 2. What works (verified here)
Run against a real local PostgreSQL with all security rules and a stand-in for Resend that records what would have been sent.

- **Invite a caregiver (desktop and phone-size browser):** on the Free plan the invitation is refused with "plan allows 1 household member" → on Family the email is "sent" and the link shown → a **brand-new person** opens the link signed out, sees the preview, creates an account, confirms their email, lands on the welcome screen with the invitation, accepts → "You've joined Lakeside" → sees names but no emails and no Invite button → the link is now "already used" → the owner takes away "see health details" and gives it back → creates "Breakfast" assigned to them → the matrix shows it → the caregiver marks it done with a note (and can't edit the task) → the owner's activity feed shows "Sam Rivera completed a task for Biscuit" and the member filter works → removing Sam sends them to the welcome screen.
- **Sitter Mode:** invite a sitter whose window opened an hour ago → they join and land on "Sitting for Lakeside" with no instructions yet → the owner writes instructions and a sitter-only "Evening walk" → the sitter sees both and marks the walk done → the owner sees "Jordan Lee · Lovely walk" in the task history → the sitter can't open the people tab → a handover report with a note is previewed → shared with passcode "biscuit" → opened in a fresh signed-out browser: wrong passcode refused, right one shows the report → turned off → "no longer available" → ending the sitter's access now → their screen says "Your sitting access has ended".
- **Transfer ownership:** "Make owner" asks to type TRANSFER, then for the password → roles swap on both sides; the new owner can invite, the old one can't.
- **Permissions and windows (API):** wrong-email acceptance refused with the expected address; revoked/expired/used links refused; a caregiver scoped to one pet can't see the other; health hidden until allowed; sitter sees nothing before the window, everything allowed during, nothing after revoke or expiry; share links expire, can be revoked, log every attempt with a truncated IP; a stranger gets "not found" everywhere; Plus-plan sitter acceptance refused with "Family plan".
- **Phone app:** TypeScript passes; iOS and Android bundles build; notification links map to the new screens (unit-tested).

## 3. What was tested

| Suite | Count | New in Phase 5 |
|---|---|---|
| Database security (pgTAP) | 205 (was 161) | 44 tests: member limit per plan; `member_profiles` hides emails; invitations readable only by owner/inviter and never writable by apps; tasks/assignments/completions per permission; **sitter window before / during / revoked / after**; sitter-only tasks; handover reports owner/family; share links ≤ 90 days; ownership transfer |
| Shared logic (unit) | 62 | — (schemas covered through the API tests) |
| Design tokens (unit) | 28 | — |
| Mobile (unit) | 3 (was 1) | Phase 5 deep links; pasted invitation links |
| API integration | 104 (was 92) | 12 tests: **T-HH-01…08** (invite incl. plan limit, email, preview; accept with wrong vs right email; revoke, resend, decline, expiry; change role; remove and leave; per-pet permissions; sitter window with scheduler notifications and Family-plan gate; ownership transfer with re-authentication) · care tasks (assignee-only reminders, calendar, "Not logged" + one follow-up, completion tied to the moment, duplicate refused, photo proof, undo, reassign, pause, plan gate) · responsibility matrix (unassigned, overlap, medications) · handover (content, PDF, passcode share link, frozen snapshot, expiry, revocation, access log) · activity feed (filters, pet-scoped visibility) |
| Website end-to-end (Playwright) | 76 (38 desktop + 38 phone-size; was 70) | 3 new journeys above, each on desktop and phone sizes; accessibility checks (axe, WCAG 2.1 AA) on the new pages including the signed-out share page |

## 4. Test results
**All 478 automated tests pass** (205 + 62 + 28 + 3 + 104 + 76). Formatting, type checks and lint are clean on web, mobile and shared code.

Bugs found by the tests and fixed:
- The new seat-limit rule broke earlier tests that added members on the Free plan (they now set the Family plan first) — and showed that the Phase 1 health tests had been adding members a Free household couldn't have.
- Share links refused to be created when the test clock was in the past (the database checks expiry against its own clock); the tests now move time by editing rows, the way real time would.
- Task completions were logged in the activity feed without their pet or status; the audit trigger now resolves both.
- A sitter outside their window landed on "set up your household" because the household row itself was hidden (D-064).
- The dashboard crashed for a member who had just been removed (the layout redirects, but Next.js renders pages in parallel); it now redirects itself.
- The handover web view printed "prepared undefined" because the date was already formatted on the server.
- Matrix cells used `aria-label` on plain spans (an accessibility failure caught by axe).

## 5. What remains incomplete (honestly)
- **Not run on a real phone.** The phone screens are bundled and type-checked only. Date/time pickers, the Share sheet and photo picking in the new screens are therefore untested on a device.
- **Email was tested against a stand-in.** Real invitation emails need your Resend key and domain (Step 7).
- **Opening an invitation link straight into the phone app** (universal links) waits for the production domain and the Apple/Google association files (Phase 11). Until then the link opens the website, which works on phones, and the app can accept from its own list or a pasted link.
- **Seats and plan features can't be bought yet** — the plan is set in the database until Phase 8. The Free plan's single seat means inviting needs the SQL line at the top of this report.
- The "view expenses" permission is stored and editable but has nothing to show until Pet Wallet (Phase 6).
- Sitters see their tasks on the calendar but the calendar's other item kinds are hidden from them by permission; the sitter screen is the intended place.
- A family member with the "invite" flag can invite through the API; the website shows the Invite button to the owner only (next pass).

## 6. Known bugs
None known at hand-over.

## 7. Accounts / credentials needed from you
| For | What | Cost | Steps |
|---|---|---|---|
| Invitation emails | Resend account + a domain you own; put the key in `.env.local` yourself | Free tier | SERVICES_AND_COSTS §Step 7 |
| Trying invitations now | Set your development household to the Family plan with the SQL line above | Free | top of this report |
| Everything from Phase 4 | Expo project, Firebase, Apple Developer ($99/yr), every-minute scheduler | as before | Steps 5–6 |

Never paste secret keys into this chat. I'll say exactly which file and line they go in.

## 8. Expected cost
- Development right now: **$0** (everything runs locally; nothing paid was used in this phase; the handover PDF is made on our own server).
- When you switch things on: nothing new — Resend's free tier covers invitations.

## 9. Next milestone — Phase 6: Pet Wallet
- Expenses: add/edit/delete with categories, receipts from the Care Inbox (invoice items you confirmed become expenses), per-pet and household totals, monthly/yearly views, CSV export.
- Insurance: policy details, documents, claim tracking, claim packs (PDF with the right records attached).
- Vet estimates read from documents, estimate comparison, assistance-application tracking (Vet Bill Rescue, M24).
- Pet care cost forecast (M19) from your real spending and schedules.
- The "view / manage expenses" permissions from this phase come alive.

Phase 6 needs nothing new from you to build; reading receipts with the real AI model still needs the OpenAI key from Phase 3.
