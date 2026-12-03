# PawPilot — API Specification (v1)

> **Status:** Phase 0 draft for owner review · **Date:** 2026-11-12
> One REST API (`/api/v1`) served by the Next.js app, used by the website, iOS and Android apps. Background work runs in Supabase Edge Functions (listed in §20). Request/response schemas are defined once as Zod schemas in `packages/shared/src/schemas/*` and exported as an OpenAPI 3.1 document (`/api/v1/openapi.json`, generated in Phase 1).

---

## 0. Plain-English summary
An API is the set of "doors" the apps knock on to read or change data. Every door checks: *Who are you?* (login token), *Are you allowed?* (household/pet permission), *Does your plan include this?* (subscription), and *Is the request well-formed?* (validation). Every change worth remembering is written to the activity log.

---

## 1. Conventions

### 1.1 Auth
- Web: Supabase session cookie (HTTP-only). Mobile: `Authorization: Bearer <access_token>`.
- Public endpoints (no auth) are marked **[public]**; share-link endpoints are marked **[token]**.
- Sensitive endpoints marked **[reauth]** require `last_reauth_at` within 10 minutes → otherwise `403 REAUTH_REQUIRED`.

### 1.2 Permission notation
`perm:view_health(pet)` = `pp_has_pet_perm(pet_id,'view_health')`. `owner(hh)` = caller is household owner. `member(hh)` = active member. `plan:feature` = server-side entitlement check (`402 PLAN_REQUIRED` with upgrade info). `quota:metric` = monthly usage reserve (`429 QUOTA_EXCEEDED` with reset date).

### 1.3 Request & response format
- JSON, UTF-8, camelCase in API (snake_case in DB; mapping in repositories).
- Dates: `YYYY-MM-DD`; instants: ISO 8601 UTC; local times `HH:mm` + `timezone` (IANA).
- Money: `{ amountCents: number, currency: "USD" }`.
- Success: `200` (read/update), `201` (create, with `Location`), `202` (accepted async job), `204` (delete).
- Envelope for lists: `{ data: T[], nextCursor: string|null }`.

### 1.4 Errors (consistent shape)
```json
{ "error": { "code": "VALIDATION_FAILED", "message": "Please enter a date in the past.", "fields": { "administeredOn": "Must not be in the future" }, "requestId": "req_..." } }
```
Codes: `UNAUTHENTICATED` 401 · `REAUTH_REQUIRED` 403 · `FORBIDDEN` 403 (only for actions on resources the user can see) · `NOT_FOUND` 404 (also returned when the resource exists in another household — avoids leaking existence) · `VALIDATION_FAILED` 422 · `CONFLICT` 409 · `PLAN_REQUIRED` 402 · `QUOTA_EXCEEDED` 429 · `RATE_LIMITED` 429 (+ `Retry-After`) · `PAYLOAD_TOO_LARGE` 413 · `UNSUPPORTED_MEDIA_TYPE` 415 · `UPSTREAM_UNAVAILABLE` 503 · `INTERNAL` 500. Messages are plain English, safe to show users.

### 1.5 Pagination, filtering, sorting
`?limit=25` (max 100) `&cursor=<opaque>` keyset pagination · `?sort=-date` (allow-listed fields) · filters as query params (`petId`, `type`, `from`, `to`, `status`, `q`).

### 1.6 Rate limits (defaults; configurable)
| Group | Limit |
|---|---|
| Auth-sensitive (`/auth/*`, invites accept, reauth) | see SECURITY_PLAN §2 |
| General authenticated API | 300 req / min / user |
| Uploads (intents) | 60 / hour / user |
| AI endpoints | 10 / min / user, plus monthly plan quota |
| Share-link views [token] | 60 / hour / link, 300 / hour / IP |
| Support form [public] | 5 / hour / IP |

### 1.7 Idempotency & concurrency
- Mutations accept `Idempotency-Key` header (stored 24 h) — required for uploads complete, dose logging, task completion, purchases sync.
- Updates accept `If-Match: <updatedAt>`; mismatch → `409 CONFLICT` ("Someone else changed this — review and try again").

### 1.8 Audit
Endpoints marked **[audit:action]** write an `audit_logs` entry in the same transaction.

---

## 2. Account & auth (M01, M26)
| Method & path | Purpose | Rules |
|---|---|---|
| `POST /auth/signup` [public] | Email registration (wraps Supabase; sends verification) | rate-limited; generic responses |
| `POST /auth/resend-verification` [public] | Resend email | rate-limited |
| `POST /auth/password/forgot` [public] | Start reset | generic response |
| `POST /auth/password/reset` [token] | Complete reset | token from email |
| `POST /auth/reauth` | Re-authenticate (password / OTP / OAuth result) | sets `last_reauth_at` [audit:account.reauth] |
| `POST /auth/signout-all` | Revoke all sessions | [audit:account.signout_all] |
| `GET /me` | Profile, households, memberships, onboarding state, plan summary | |
| `PATCH /me` | Update name, display name, timezone, units, ZIP | |
| `POST /me/avatar/upload-intent` · `POST /me/avatar/complete` | Profile photo | image only |
| `PATCH /me/email` [reauth] | Change email (verification to new address) | [audit:account.email_changed] |
| `PATCH /me/password` [reauth] | Change password | [audit] |
| `GET /me/sessions` · `DELETE /me/sessions/:id` | Active sessions where practical | |
| `GET /me/privacy` · `PATCH /me/privacy` | AI consent, marketing opt-in, analytics opt-in | |
| `GET /me/onboarding` · `PATCH /me/onboarding` | Step status, skip/dismiss | |
| `POST /me/export` (`{includeDocuments=true}`) [reauth; rate limit: dataExport 5/h] | **As built (Phase 7):** returns the ZIP directly — `README.txt`, `manifest.json`, `data/<table>.json|csv` for every table the caller can read (row-level security), `documents/<pet>/…`, `photos/…`; secrets and search indexes left out (D-086) | [audit:account.data_exported] |
| `POST /me/deletion` [reauth] | Request account deletion with household decisions | 202 [audit] |
| `DELETE /me/deletion` | Cancel during grace period | |

## 3. Households, members, invitations, permissions (M09) — **as built in Phase 5**
| Method & path | Purpose | Rules |
|---|---|---|
| `POST /households` | Create household | verified email |
| `GET /households/:hid` · `PATCH /households/:hid` | View / rename / timezone | member / owner |
| `GET /households/:hid/members` | Members with role, per-pet permissions and sitter windows; emails only for the owner | member |
| `PATCH /households/:hid/members/:mid` `{role:'family'|'caregiver'}` | Change role; per-pet flags reset to that role's template | owner [audit:member.role_changed] |
| `PUT /households/:hid/members/:mid/permissions` `{pets:[{petId, permissions}]}` | Replace per-pet flags (applies at once) | owner [audit:permissions.changed] |
| `DELETE /households/:hid/members/:mid` | Remove a member — or leave, when `:mid` is you. Ends sitter windows, clears assignments and reminder recipients, notifies the person | owner, or self [audit:member.removed / member.left] |
| `POST /households/:hid/transfer-ownership` `{memberId}` [reauth] | Make a family member the owner; you become family with full access | owner [audit:household.ownership_transferred] |
| `POST /households/:hid/invitations` | Invite by email: `{email, role, petScope?, sitterStartsAt?, sitterExpiresAt?, visibleSections?, message?, expiresInDays}` → `InvitationDto` + `link` (and `emailSent`). Token: 32 random bytes, only its hash stored, 7-day default expiry, bound to the email | owner or `invite` flag; member limit → **402 PLAN_REQUIRED** [audit:member.invited] · rate limit `invite` 20/h |
| `GET /households/:hid/invitations` | All invitations with status (pending/accepted/declined/revoked/expired) | owner / inviter |
| `POST /households/:hid/invitations/:iid` | Resend: new token (old link dies), max 5 | owner / inviter |
| `DELETE /households/:hid/invitations/:iid` | Revoke | [audit:invitation.revoked] |
| `GET /invitations/preview?token=` | Household name, inviter, role, pet names, message, window, `emailMatches` (null when signed out) | auth optional; no emails or ids |
| `POST /invitations/accept` `{token}` or `{invitationId}` | Accept: email must match the signed-in verified email; creates membership, per-pet permissions (scope + role template), and for sitters the access window + empty instructions; notifies the inviter | [audit:member.joined] |
| `POST /invitations/decline` | Decline; the inviter is told | |
| `GET /invitations/mine` | Invitations waiting for the signed-in email | |
| `GET /households/:hid/matrix` | Responsibility matrix (M16): tasks, medications, preventive care, appointments × active members; `unassigned` / `overlapping` per row | member (rows limited to what you may see) |
| `GET /households/:hid/activity?petId=&actorId=&action=&from=&to=&before=&limit=` | Audit trail feed (M22) with plain-English text per entry | member; permission-filtered (owner sees everything) |

## 4. Pets & contacts (M02)
| Method & path | Purpose | Rules |
|---|---|---|
| `GET /pets?householdId=&includeArchived=` | List accessible pets | RLS |
| `POST /pets` | Create pet | owner/family; plan:max_pets [audit:pet.created] |
| `GET /pets/:id` | Pet profile | perm:view |
| `PATCH /pets/:id` | Edit profile | perm:edit_records [audit:pet.updated] |
| `POST /pets/:id/photo/upload-intent` · `/photo/complete` | Profile photo | |
| `POST /pets/:id/archive` · `POST /pets/:id/unarchive` | Archive/restore | owner [audit] |
| `DELETE /pets/:id` | Delete permanently (body: `confirmName`) | owner [audit:pet.deleted] |
| `GET /pets/:id/dashboard` | Per-pet dashboard aggregate | perm:view (sections filtered by perms) |
| `GET /pets/:id/weights` · `POST` · `PATCH /weights/:wid` · `DELETE` | Weight history | |
| `GET /contacts?kind=` · `POST /contacts` · `PATCH /contacts/:id` · `DELETE /contacts/:id` | Vets, emergency vets, pharmacies, insurers, people | member (view) / edit_records |

## 5. Dashboard (M03)
| `GET /dashboard?householdId=&petId=` | Aggregated: today's tasks, upcoming appointments, med reminders, vaccines due, preventive due, overdue, recent docs, recent visits, caregiver activity, assigned-to-me, monthly expenses (if perm), alerts, onboarding card | Only sections with data + perms; no placeholders |

## 6. Documents — Care Inbox (M04)
| Method & path | Purpose | Rules |
|---|---|---|
| `POST /documents/upload-intents` | Body: `{filename, mimeType, sizeBytes, petId?, source}` → `{documentId, uploadUrl, uploadToken, expiresAt}` | perm:manage_documents; quota:storage; type/size checks |
| `POST /documents/:id/complete` | Verify object, hash, duplicates → `{status:'queued', duplicates:[...]}` | Idempotency-Key [audit:document.uploaded] |
| `GET /documents` | List/search; filters `petId,type,status,from,to,q,archived`; sort `-createdAt,documentDate,title` | perm:view_documents |
| `GET /documents/:id` | Metadata + status + latest extraction summary | |
| `GET /documents/:id/file?variant=original|thumbnail` | Returns `{url, expiresIn:300}` signed URL | perm:view_documents |
| `GET /documents/:id/download` | Same, with `Content-Disposition: attachment` | |
| `PATCH /documents/:id` | Rename, set type, assign pet(s), tags | manage_documents [audit:document.edited] |
| `POST /documents/:id/archive` · `/unarchive` | | [audit] |
| `DELETE /documents/:id` | Delete (never automatic) | manage_documents [audit:document.deleted] |
| `POST /documents/:id/cancel` | Cancel processing | |
| `POST /documents/:id/reprocess` | Retry failed/new version | quota:ai_extractions |
| `GET /documents/:id/duplicates` | Potential matches | |
| `POST /documents/:id/duplicates/:dupId/resolve` | `{resolution:'kept_both'|'removed_new'|'removed_existing'|'dismissed'}` | removal requires explicit choice [audit] |
| `GET /documents/:id/extraction` | Latest extraction with per-field value, verbatim text, page, confidence, needsReview, reviewState | |
| `POST /documents/:id/extraction/review` | Batch field actions `[{fieldPath, action:'confirm'|'correct'|'reject', value?}]` | edit_records [audit:extraction.reviewed] |
| `POST /documents/:id/extraction/confirm` | Create records from confirmed fields (atomic RPC); returns created record IDs; only confirmed fields used | edit_records [audit:extraction.confirmed] |
| `GET /documents/uploads/history` | Upload history (who/when/status) | |

## 7. AI Assistant (M05)
| Method & path | Purpose | Rules |
|---|---|---|
| `GET /assistant/conversations` · `POST /assistant/conversations` (`{petId?}`) | List / start | own only |
| `GET /assistant/conversations/:cid` · `DELETE` | Read / delete | own only |
| `POST /assistant/conversations/:cid/messages` | Ask; **streams** answer (SSE). Response final event: `{answer, citations:[{type,id,title,deepLink,provenance}], uncertainty, emergency:boolean, safetyNotice?}` | quota:ai_messages; rate-limited; evidence restricted to caller's permissions |

## 8. Health records & timeline (M06) — **as built in Phase 4**
| Method & path | Purpose | Permission |
|---|---|---|
| `GET /timeline?petId=&types=&provenance=&q=&from=&to=&limit=` | Unified timeline (records, vaccinations, medications, weights, attended vet visits), newest first | view_health |
| `GET /timeline?…&format=csv\|pdf` | Same list as a download (CSV has formulas neutralized) | view_health |
| `POST /health-records` · `GET /health-records/:id` · `PATCH` · `DELETE` | CRUD (`petId` in the body on create) | edit_records [audit] |
| `GET /health-records/:id/revisions` | Edit history (trigger-written) | view_health |

## 9. Medications & adherence (M07, M17) — as built
| Method & path | Purpose |
|---|---|
| `GET /medications?petId=&status=` · `POST /medications` | List / create. `dosageText` and `frequencyText` are required and stored verbatim. Optional `schedule {times[], recurrence, startsOn, endsOn, leadMinutes[], remind}` creates the reminder |
| `GET /medications/:id` · `PATCH` · `DELETE` | Detail / edit (schedule included) / delete |
| `POST /medications/:id/status` | `{status:'discontinued'\|'completed', reason?}` or `{status:'active'}` to restart [audit] |
| `GET /medications/:id/logs?limit=` · `POST /medications/:id/logs` | Dose logs; ad-hoc log `{status:'given'\|'skipped', administeredAt?, note?, skipReason?}` (not in the future) — complete_tasks |
| `DELETE /medication-logs/:id` | Undo a log (reopens its reminder moment) |
| `GET /medications/:id/refills` · `POST` | Refill events `{refilledOn, quantity?, notes?, nextRefillDueOn?}` (decrements refills left) |
| `GET /medications/:id/adherence?from=YYYY-MM-DD&to=YYYY-MM-DD[&format=csv]` | Rows `{at, scheduled, reminder, delivery, log}` for whole local days (≤ 1 year); unanswered is labeled "Not logged" |
| `POST /occurrences/act` | `{reminderId, scheduledFor, action:'complete'\|'skip'\|'snooze'\|'reopen', snoozeMinutes?, note?}` — for doses this also writes the dose log; 409 if already logged; 404 if the moment isn't in the schedule — complete_tasks |

## 10. Vaccinations & preventive care (M08) — as built
| Method & path | Purpose |
|---|---|
| `GET /vaccinations?petId=` · `POST` · `GET/PATCH/DELETE /vaccinations/:id` | `nextDueOn` is never computed; the database requires a provenance (owner_entered when you set it, document_confirmed via Ready to add). `remind`, `remindDaysBefore` |
| `GET /preventive-care?petId=` · `POST` · `GET/PATCH/DELETE /preventive-care/:id` | Owner-chosen `recurrence` (or one-time), `nextDueOn`, `time`, `leadMinutes[]`, `active` (pause/resume), `attachmentDocumentId` |
| Completion | via `POST /occurrences/act` (updates `lastCompletedOn`, history comes back in the DTO) |
| `GET /ready-to-add?petId=` · `POST /ready-to-add/:id {fields}` · `DELETE /ready-to-add/:id` | Confirmed document details → medication / vaccination / health record, or dismiss |

## 11. Appointments, calendar, reminders (M11) — as built
| Method & path | Purpose |
|---|---|
| `GET /calendar?from=&to=&petId=&kinds=&status=open\|done\|all` | Unified items (≤ 92 days) in the household time zone: appointments, doses, preventive, vaccination due, refills, events — each with `status`, `reminderId`, `canComplete` |
| `GET /appointments?petId=&upcoming=` · `POST` · `GET/PATCH/DELETE /appointments/:id` | `date`+`startTime` in the household zone; `PATCH {status}` for attended/cancelled/scheduled [audit] |
| `POST /calendar/events` · `GET/PATCH/DELETE /calendar/events/:id` · `POST /calendar/events/:id/cancel` | Custom reminders/events (pet or household). PATCH/cancel take `{scope:'this'\|'following'\|'all', occurrence}` for repeating events |
| Snooze / acknowledge | via `POST /occurrences/act` (`snooze`, `reopen`) |
| `GET /calendar/feeds` · `POST {householdId}` · `DELETE /calendar/feeds/:id` | Private ICS link (URL returned once; hash stored) |
| `GET /calendar/feed/:token` [no auth, rate-limited] | `text/calendar`, 2 weeks back / 11 weeks ahead, only what the owner may see |

## 12. Notifications (M25) — as built
| Method & path | Purpose |
|---|---|
| `GET /notifications?filter=all\|unread\|archived&before=&limit=` | Page `{items, unread, nextBefore}`; items carry the reminder moment so they can be acted on |
| `GET /notifications/unread` | `{unread}` for the bell |
| `POST /notifications/mark` | `{ids}` or `{all:true}` + `action: read\|unread\|archive\|unarchive` |
| `GET /notifications/preferences` · `PATCH` | Channels per category, quiet hours (both or neither), bypass list, follow-up delay; account alerts can't be fully off |
| `GET /push-tokens` · `POST {token, platform, deviceName?, appVersion?}` · `DELETE {id}\|{token}` | Phones; a token moves to whoever signs in on it |
| `POST /api/internal/jobs` [CRON_SECRET] | Runs the notification cycle (materialize → dispatch → unanswered → send → receipts) and then document jobs |

## 13. Care tasks, Sitter Mode, handover, share links (M09, M10, M16, M18) — **as built in Phase 5**
| Method & path | Purpose |
|---|---|
| `GET /care-tasks?householdId=&petId=&mine=true&includeInactive=true` · `POST /care-tasks` · `GET/PATCH/DELETE /care-tasks/:id` | Care tasks: type (feeding, walking, medication, grooming, litter, enrichment, appointment, custom), pet or whole household, instructions, notes, start date, time or all-day, recurrence (same rules as reminders), end date, lead times, `requiresPhotoProof`, `remind`, `assigneeMemberIds`, `active` (pause/resume). Each task is a reminder (`source_type = care_task`, category `caregiver_task`) whose recipients are the assignees; it appears on the calendar as kind `task`. Assigning needs the Family plan (**402**). Sitter-only tasks carry `sitterAccessId` |
| `POST /care-tasks/:id/completions` `{status:'completed'|'skipped', scheduledFor?, note?}` | Mark a moment done/skipped (409 if already logged) or log an ad-hoc completion [audit:task_completion.created]. Also reachable through `POST /occurrences/act` from the calendar |
| `DELETE /task-completions/:id` | Undo (your own, or owner/family) |
| `PUT /task-completions/:id/photo` (raw image) · `GET …/photo` | Photo proof (re-encoded, location data stripped; private bucket `task-photos`) |
| `GET /households/:hid/sitter-access` · `POST` `{memberId, startsAt, expiresAt, petIds, visibleSections, label?}` | Windows for people who joined as sitters; overlapping windows for the same sitter are refused; Family plan only (**402**) [audit:sitter_access.created] |
| `GET /sitter-access/:id` · `PATCH` (end time, pets, sections, label) · `DELETE` (end now; the sitter is notified) | Review / change / revoke [audit:sitter_access.revoked] |
| `GET /sitter-access/:id/instructions` · `PUT` | Feeding, medication, care notes, emergency notes, house notes, owner contact (owner/family write; the sitter reads inside the window) |
| `GET /sitter/overview` | The sitter's screen, only inside the window (otherwise `data: null`): household, instructions, pets (photos, allergies, conditions, care notes), medications when health is visible, today's tasks, emergency and vet contacts, owner contact |
| `POST /api/internal/jobs` (scheduler) | Also notifies owners/sitter when a window starts or ends [audit:sitter_access.started / ended] |
| `GET /handover-reports?householdId=` · `POST` · `GET/PATCH/DELETE /handover-reports/:id` | Handover reports (M18): title, pets, which sections and your own notes per section, optional sitter whose instructions to include, validity dates |
| `GET /handover-reports/:id/content` (`?format=pdf`) | The report built from live data (profile, feeding, medications, schedule, health, emergency, vet, appointments, responsibilities, notes); PDF via pdf-lib |
| `POST /handover-reports/:id/share` `{expiresInDays ≤ 90, passcode?, allowDownloads}` | Share link: frozen snapshot, token hash only, optional scrypt-hashed passcode → `url` (rate limit `share` 60/h) [audit:share_link.created] |
| `DELETE /share-links/:id` | Turn a link off [audit:share_link.revoked] |
| `POST /share/:token` `{passcode?}` (`?format=pdf`) | Public, no auth: `{state:'ok', content, allowDownloads, expiresAt}` · `{state:'passcode', wrong}` · `{state:'gone'}`; every attempt is logged with a truncated IP; `X-Robots-Tag: noindex` |

## 14. Pet Wallet: expenses, insurance, claims, forecast (M12, M19) — **as built in Phase 6**
All amounts are whole cents. Plans: expenses and the forecast need Plus or Family, insurance and Claim Pack need Family — refused with **402** and a plain sentence. Permissions per pet: `view_expenses`, `manage_expenses`, `view_insurance`; shared (no-pet) expenses follow D-079.

| Method & path | Purpose |
|---|---|
| `GET /expense-categories` · `POST {name}` (201; 409 if the name exists) · `PATCH /expense-categories/:id {archived}` | 9 standard categories + your own (custom ones can be archived/restored; standard ones can't) |
| `GET /expenses?petId=<id>|shared&categoryId=&kind=actual|estimated&from=&to=&q=&sort=date_desc|date_asc|amount_desc|amount_asc&limit=&offset=` | `{data, total, actualCents, estimatedCents}` |
| `POST /expenses` (201) · `GET/PATCH/DELETE /expenses/:id` | `{petId|null, kind, amountCents, currency, spentOn, categoryId, provider, description, paymentNotes, receiptDocumentId, vetEstimateId}`; `fromReadyDocumentId` turns a confirmed Care Inbox document into an expense (409 if already used); a paid expense can't be dated in the future (422) [audit:expense.*] |
| `GET /expenses/export?format=csv|pdf&petId=&categoryId=&kind=&from=&to=` | CSV (formula-safe) or PDF report |
| `GET /wallet/summary?petId=&categoryId=&from=&to=` | Totals by month (every month, zeros included), year, category and pet; `actualCents` vs `estimatedCents`; `upcomingEstimatedCents`; other currencies listed separately |
| `GET /wallet/ready` · `POST /wallet/ready {documentId, kind}` | Confirmed documents with money details waiting to be added (kind `expense`, `estimate`, `insurance`) · dismiss one |
| `GET /insurance/policies?petId=` · `POST` (201) · `GET/PATCH/DELETE /insurance/policies/:id` | Insurer, plan, number, dates, premium + interval, deductible + type, reimbursement %, annual limit, coverage text, reimbursement info, notes, status, linked documents; `remindRenewal` + `renewalLeadDays` create a money reminder (calendar link `/wallet/insurance?policy=<id>`) |
| `GET /insurance/claims?petId=&policyId=` · `POST` (201) · `GET/PATCH/DELETE /insurance/claims/:id` | Manual tracking: reference, dates, claimed / reimbursed amounts, status (`draft` … `closed`), notes |
| `GET /insurance/claims/:id/documents` · `PUT {documents:[{documentId, role, checklistDone}], order:'chronological'|'custom'}` | Candidates for that pet with a suggested role · set the pack's documents |
| `GET /insurance/claims/:id/pack` | Claim Pack PDF: cover with claim details, checklist and an index with page numbers, then every document (PDF pages or images) [audit:claim.pack_generated] |
| `GET /forecasts` · `POST {name, petId?, horizonMonths, prefill}` (201) · `GET/PATCH/DELETE /forecasts/:id` | Forecast with items, month-by-month estimates next to what was actually paid, monthly/yearly/total, by category |
| `GET /forecasts/:id/suggestions` · `POST /forecasts/:id/items` · `PATCH/DELETE /forecast-items/:id` | Suggestions from premiums, medications, routine care due, repeating expenses and estimated costs (`amountCents: null` when PawPilot can't know the price) · items (once/weekly/monthly/quarterly/yearly) |

## 15. Vet Bill Rescue (M24) — **as built in Phase 6**
Estimates, comparisons, questions and out-of-pocket need Plus or Family; the Assistance Finder and applications are on every plan (D-075). Every generated sentence passes `checkBillSafety` (no fraud, "unnecessary", guarantees, payment-plan promises, delaying care, price equivalence or diagnosis).

| Method & path | Purpose |
|---|---|
| `GET /vet-bills/overview` | Estimates, comparisons, question lists, applications, cost cases, 12-month vet-cost history, number of documents ready, plan flags |
| `GET /vet-bills/documents` | Confirmed estimates/bills with line items not yet opened in Vet Bill Rescue |
| `GET /vet-estimates?petId=` · `POST` (201) · `GET/PATCH/DELETE /vet-estimates/:id` | `docKind` estimate / itemized_bill / final_invoice / treatment_breakdown; lines with amount or range, quantity, optional/declined, kind of charge (suggested from the wording); totals, tax, fees, discount, ranges, exclusions, payment terms, notes, `relatedEstimateId`; `fromReadyDocumentId` builds it from the confirmed document. Response includes `totalsCheck` and `urgent` |
| `GET /vet-estimates/:id/analysis` · `POST {useAi}` | Explanation of each line (glossary first; AI only for unknown lines, needs AI consent and one AI message — 403 `ai_consent` otherwise), unclear lines with suggested questions, look-alike lines, totals check, and for bills the line-by-line difference from the related estimate |
| `GET /vet-estimates/:id/questions` · `GET /estimate-comparisons/:id/questions` | The question list for that estimate/comparison (created on first request) |
| `GET/PUT /question-lists/:id` · `POST /question-lists/:id/refresh` | Edit, add your own, mark answered with notes · refresh suggestions keeping yours and anything answered |
| `GET /vet-estimates/:id/summary` | Printable PDF summary |
| `GET /estimate-comparisons` · `POST {petId, title, estimateIds (2–4)}` (201) · `GET/PATCH/DELETE /estimate-comparisons/:id` | Side by side by kind of charge with "only on some" flags, totals, exclusions, payment terms, details to ask about, and the lowest-price notice. Never ranked |
| `GET /cost-cases` · `POST` (201) · `GET/PATCH/DELETE /cost-cases/:id` | Out-of-pocket: links to an estimate, final bill, claim and application, or amounts you enter (yours win); each figure says where it came from and whether it's an estimate |
| `GET /assistance/search?zip=&types=&types=&species=&radiusMiles=&q=` | Verified directory listings for the ZIP (national, by state, or within distance), grouped by kind, with last-verified date, sources, notice and ZIP data credit; 422 for a non-existent ZIP |
| `GET /assistance/programs/:id` · `POST /assistance/programs/:id/report {kind, note}` (201) | Detail · report outdated information |
| `GET /assistance/applications` · `POST {programId | customProgram, petId?}` (201) · `GET/PATCH/DELETE /assistance/applications/:id` | Saved programs (a snapshot of the listing), checklist, status, dates, amounts, contact, notes, follow-up reminder (calendar link `/vet-bills/applications/<id>`) |
| `PUT /assistance/applications/:id/documents` · `GET /assistance/applications/:id/pack` | Attach documents · application pack PDF (never sent anywhere by PawPilot) |

## 16. Reports & sharing (M13, M14, M15, M18, M23) — **as built in Phase 7**
Every report is assembled on request from live data the caller may see, as one `ReportContent` shape (`kind, title, subtitle, generatedAt, timezone, lastUpdated, photo (small JPEG data URL), notice, sections[{key,label,text,items[]}], documents[]`). The editor preview, the PDF, the card image and share links all use it. Nothing is stored as a generated file.

| Method & path | Purpose |
|---|---|
| `GET /vet-visit-preps?petId=` · `POST /vet-visit-preps` (`{petId, appointmentId?, title?}`) [Plus/Family; view_health + edit_records] | List / start a summary (201) [audit:vet_visit_prep.created] |
| `GET /vet-visit-preps/:id` | The summary + `content` + `candidates` (every line per section, incl. removed ones) + `shareLinks` |
| `PATCH /vet-visit-preps/:id` (`title, appointmentId, sections{key:{included,text,removed[]}}, observations, questions[], documentIds[]`) · `DELETE` | Edit / delete (delete turns its links off) |
| `GET /vet-visit-preps/:id/file` | PDF |
| `POST /vet-visit-preps/:id/share` (`{expiresInDays 1–90, passcode?, allowDownloads}`) | Link to a frozen copy (201, URL shown once) |
| `GET /pets/:id/passport` [view_health] · `PATCH` (`sections[], documentIds[], notes`) [edit_records] | Passport settings + `content` + `shareLinks`, `canShare` |
| `GET /pets/:id/passport/file` · `POST /pets/:id/passport/share` [Plus/Family; owner or manage_sharing] | PDF · link with chosen documents |
| `GET /pets/:id/emergency-card` [view] · `PATCH` (`emergencyContacts ≤4, showOwnerPhone, includeAllergies, includeMedications, importantNotes`) [edit_records] | Card for everyone caring for the pet (D-083) |
| `GET /pets/:id/emergency-card/file?format=pdf|png` | PDF to print or phone-sized PNG (1080 px wide) |
| `GET /pets/:id/lost-pet` · `PATCH` (`identifyingInfo, lastSeen, showMicrochip, showOwnerPhone, showOwnerEmail, showEmergencyContacts, extraContact`) | Lost Pet pack |
| `GET /pets/:id/lost-pet/file` · `POST /pets/:id/lost-pet/share` [reauth] | Flyer PDF · public link |
| `GET /share-links` | Every link the caller can manage (owner: the household’s; others: their own) with kind and subject |
| `DELETE /share-links/:id` | Turn a link off at once [audit:share_link.updated] |
| `POST /share/:token` (`{passcode?}`) [public, rate-limited] · `?format=pdf` | Opens the frozen copy (`state: ok|passcode|gone`, `kind`), logs every open with a truncated IP |
| `POST /share/:token/documents/:docId` (`{passcode?}`) [public] | One of the link’s documents, only when downloads are allowed |

## 17. Checklists (M20) — **as built in Phase 7**
| Method & path | Purpose |
|---|---|
| `GET /pets/:id/checklists` | Checklists, the suggested life stage and the ones still available for the pet’s species |
| `POST /pets/:id/checklists` (`{lifeStage}`) [edit_records] | Start one from its template (201; 409 if it exists; 422 wrong species) |
| `GET /checklists/:id` · `DELETE` | One checklist / remove it (and its reminders) |
| `POST /checklists/:id/items` (`{title, description?}`) [edit_records] | Your own item |
| `PATCH /checklist-items/:id` (`completed, note` [complete_tasks or edit_records], `hidden` [edit_records]) · `DELETE` | Tick, note, hide, delete — returns the whole checklist |
| `PUT /checklist-items/:id/reminder` (`{date, time='09:00', remove?}`) [edit_records] | One-time reminder (`source_type checklist_item`, category `checklist`) |

## 18. Search (M21) — **as built in Phase 7**
| Method & path | Purpose |
|---|---|
| `GET /search?q=&petId=&types=&from=&to=&documentType=&natural=&limit=` [rate limit: search] | Runs every query with the caller’s own database permissions. Types: pet, document (title, file name, tags, kind, text inside), health_record, medication, vaccination, appointment, expense, claim, task, note. Results `{type, id, title, snippet, petId, petName, date, link}` newest first. `natural=true` [Plus/Family] returns `interpreted {keywords, petIds, types, documentType, from, to, latestOnly, explanation[]}` — understood without AI; adds meaning search inside documents only when AI reading is on and the household has indexed documents |

## 19. Subscriptions & usage (M26, §20 of master command) — **as built in Phase 8**
Purchases happen in the App Store, Google Play or the website checkout (Paddle, through RevenueCat Web); the server never takes a payment. The household id is the RevenueCat customer id (D-091).

| Method & path | Purpose |
|---|---|
| `GET /plans` [public] | Plan definitions (limits, features, proposed prices) |
| `GET /subscription` | The caller's household: `plan`, `status`, `summary` (plain words), `store`, `storeLabel`, `billingPeriod`, `periodEnd`, `trialEndsAt`, `graceEndsAt`, `cancelAtPeriodEnd`, `billingIssue`, `manageUrl` (store page or Paddle portal), `usage[]` (pets, members, storage, AI reads, assistant questions — used/limit/over), `readOnly[]` (Plus data kept read-only), `isOwner`, `billing {web, sync}` |
| `POST /subscription/sync` [owner] | After buying or "Restore purchases": the server asks RevenueCat (secret key) and updates the plan; 503 when not set up or RevenueCat is unreachable [audit:subscription.changed] |
| `POST /webhooks/revenuecat` [public; `Authorization: Bearer <REVENUECAT_WEBHOOK_AUTH>`] | One event per change. Idempotent by event id (`billing_events`), sandbox ignored in production, unknown customers ignored, out-of-order events skipped, transfers move the plan. With the secret key, re-reads the customer from RevenueCat. 200 `{ok, outcome: processed|duplicate|ignored}`; 401 wrong password; 503 not set up; 500 → RevenueCat retries [audit:subscription.changed; notification category `subscription`] |

Website checkout and the "Change or cancel" portal are handled by RevenueCat Web/Paddle in the browser (`@revenuecat/purchases-js`), so there are no `/billing/web/*` routes. After a paid plan ends, Plus/Family data answers **402** with "read-only" on any change (D-094).

## 20. Support & public (M26, website)
| `POST /support/requests` [public or auth] | Contact, bug report, feedback (optional screenshot) |
| `GET /help/articles` · `GET /help/articles/:slug` [public] | Help center/FAQ (MDX content in repo) |

## 21. Admin (internal, `app_admins` only, MFA required)
| `GET /admin/assistance/programs?status=` · `POST` · `PUT /admin/assistance/programs/:id` · `POST /admin/assistance/programs/:id/status {action: verify|pause|retire|unverify, notes}` | **Built in Phase 6.** Directory editors only (others get 404); writes need a password check from the last 10 minutes (403 `REAUTH_REQUIRED`); any edit sends the listing back to unverified. MFA for admins: Phase 10 |
| `GET /admin/assistance/reports` · `POST /admin/assistance/reports/:id {status}` | **Built in Phase 6.** User-reported issues: fixed / dismissed |
| `GET/POST/PATCH /admin/checklist-templates` | Life-stage template content |
| `GET /admin/metrics/ai-cost` | Spend dashboard |

## 22. Background jobs (Supabase Edge Functions + pg_cron)
| Function | Trigger | Job |
|---|---|---|
| `process-document` | pgmq queue (cron every 30 s + enqueue ping) | validation → AI classify → extract → validate → store → notify |
| `materialize-occurrences` | cron hourly | expand reminders 14 days ahead (DST-safe) |
| `dispatch-notifications` | cron every minute | due occurrences → notifications → push/email with dedupe, quiet hours, snooze |
| `push-receipts` | cron every 15 min | fetch Expo receipts → delivery status; invalidate dead tokens |
| `mark-unanswered` | cron every 5 min | occurrences past window → `unanswered` + single follow-up |
| `expire-access` | cron every 5 min | sitter windows ended, invitations expired, share links expired → status + audit + notifications |
| `generate-report` | queue | PDF/CSV/ZIP builds (reports, packs, exports) |
| `purge-deleted` | cron daily | account deletions past grace, storage objects of deleted rows, expired reports |
| `revenuecat-webhook`, `billing-webhook` | HTTP | entitlement sync |
| `embed-chunks` | queue | embeddings for confirmed/extracted text |
| `refill-and-renewal-scan` | cron daily | refill due, insurance renewal, assistance follow-ups reminders |

## 23. Versioning
Breaking changes → `/api/v2`. Mobile apps send `X-App-Version`; server can return `426 UPGRADE_REQUIRED` with store link when a minimum version is enforced.
