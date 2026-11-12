# Phase 3 — Documents & AI · Milestone report

**Date:** 2026-11-12

**Status:** built and tested on the website, API and database, using a stand-in for the AI service. The iPhone and Android screens are built and compile, but have not been opened on a phone yet.

**What's needed before the AI is live:**
- Your OpenAI account and key, with a hard spending limit.
- A check of how well the real AI reads your sample documents.

New decisions from this phase are logged in `DECISIONS.md` as D-040 to D-051. All of them can be reversed.

---

## 1. What was implemented

### Database (1 new migration, 10 in total)
- **New tables:**
  - Documents, and resumable upload sessions.
  - Duplicate matches.
  - AI readings. Each reading is kept exactly as produced and never edited.
  - A record of every review decision.
  - Confirmed details.
  - Searchable document text, with AI search vectors (pgvector).
  - A background job queue.
  - AI usage and cost records, plus monthly allowances.
  - Private assistant conversations.
- **Security:** row-level security on every new table.
  - People can only ever see documents for pets they're allowed to see.
  - Assistant chats are private, even from the household owner.
  - Nobody can write AI readings, change their own allowance or touch the job queue from an app.
- **Automatic records:**
  - Document uploads, changes and deletions go into the history.
  - A document's name is kept in the history even after the document is deleted.
  - "Upload existing records" in Getting started ticks itself on the first upload.

### Uploads
- **Resumable:** files are sent in 4 MB pieces. A dropped connection resumes and sends only the missing pieces. Progress is shown on web and phone.
- **File checks:**
  - The real file type is read from the file's content, so a program renamed to "invoice.pdf" is refused.
  - Size, page count and storage limits come from your plan.
  - Password-protected or damaged PDFs get a clear message.
- **Photos:** rotation is fixed, and location and camera details are removed.
- **Phone scans:** you photograph each page and the server turns them into one PDF.
- **Thumbnails and page pictures:** every document gets a thumbnail. Each page is shown as a picture made on the server, so no PDF plugin is needed and the same viewer works everywhere.
- **Search without AI:** the text inside PDFs becomes searchable straight away.
- **Duplicate warnings** (nothing is ever deleted automatically). A new upload is flagged when it is:
  - an identical file,
  - the same picture saved again,
  - the same text, or
  - the same file name and size.

### Care Inbox (website and phone)
- Search, including text inside documents.
- Filters by pet, type, status and date; four sort orders; paging.
- An Archived view.
- AI allowance and storage use for the month.
- Preview, download (web) or share the original (phone).
- Rename, add labels, move to another pet, and set the type or date yourself.
- Archive, and permanent delete after a confirmation.
- Upload history.
- Side-by-side comparison of duplicates: keep both, or delete the new one or the older one.

### AI reading
- **Consent first:** it runs only if you've turned on "Let AI read documents".
- **Runs in the background:** the page updates by itself. You can stop it; if it hadn't started, the read is given back.
- **What the AI returns:**
  - The document type.
  - A short plain-English summary.
  - The names of the pets on the document.
  - Clinic, vet, dates and weight.
  - Medications, with dosage, frequency and instructions copied exactly as written.
  - Vaccinations (next due date only if printed), treatments, lab results, and conditions written on the document.
  - Invoice items, fees, tax and totals.
  - Insurance numbers and follow-up instructions.
  - For every value: the page it's on, the exact quote, and how confident the AI is.
- **Our own checks after the AI answers:**
  - Dates and amounts are understood or flagged.
  - Dose wording that isn't on the document is flagged.
  - Due dates the AI couldn't point to on the page are dropped.
  - Items are checked against the total.
  - A pet name that doesn't match is flagged.
  - Hidden "instructions to the AI" inside a document are flagged.
  - Low-confidence values are flagged.
- **Second reading:** if the first reading clearly struggles, a stronger model reads it again.
- **Retries and failures:** busy or timed-out requests are retried with growing waits. After that the document shows a plain-English failure and the read is given back.
- **Costs:**
  - Every AI call is logged with tokens and cost. Your documents and questions are never logged.
  - Plan allowances apply (Free: 3 reads and 10 questions a month).
  - PawPilot has its own daily ($5) and monthly ($10) cut-off.
  - If OpenAI's own hard limit is reached, documents wait instead of failing.

### Review and confirm
- The page picture sits side by side with every value found.
- Each value shows its confidence and the quote from the document. "Show page N" jumps to the right page, and values needing a check are highlighted with the reason.
- For each value you choose **Correct**, **Fix** or **Remove**. "Mark the high-confidence details as correct" does all the easy ones in one go.
- **Only what you mark or fix is saved.** Anything left undecided is not saved.
- **Where confirmed details go:**
  - The weight goes into the weight history, linked to the document.
  - The clinic can be added to Vets and contacts or linked to an existing one.
  - The type and date go onto the document.
  - Medications, vaccinations, follow-ups, invoice items and insurance details are kept until their sections ship (Phases 4 and 6). They won't be lost.
- Every decision is recorded. A confirmed document can be reopened and reviewed again.

### Paperwork Assistant (website and phone)
- **Streaming answers:** answers appear as they're written, and you can stop them.
- **Citations:** answers link to the exact document and page.
- **Uses only what you may see:**
  - Your pets' profiles, and weights if you may see health details.
  - The document list.
  - Details confirmed from documents.
  - The most relevant passages, found by keyword and AI search.
- **Labels the AI is given:** "read by AI but not confirmed", "confirmed by you" and "couldn't be read".
- **Safety:**
  - Emergency questions get emergency guidance first.
  - Questions about doses, diagnoses or whether a treatment was needed get a "please ask your vet" note.
  - Answers that drift into medical advice get the same note.
  - The assistant is told never to invent details.
- Suggested questions, past conversations, and rename or delete.

### Everywhere else
- **Navigation:** "Care Inbox" and "Assistant" were added on the website; "Inbox" and "Assistant" tabs on the phone.
- **Dashboard and Home:**
  - A "documents ready to review" alert.
  - Recent documents.
  - Quick actions: "Upload document" and "Ask the assistant".
- **Pet profile:** a Documents section.
- **Getting started:** the "Upload existing records" step is live.

## 2. What works (verified here)
Everything below was run against a real database with all the security rules, private file storage, and a stand-in for OpenAI that speaks OpenAI's actual API format, including streaming and search vectors.

- **The full journey on desktop and phone-size browsers:**
  1. Upload a vet PDF; AI reads it.
  2. Open the review screen and confirm the high-confidence values.
  3. Fix the weight. Add the clinic to contacts.
  4. The weight shows in the weight history and the clinic in contacts.
  5. Search finds "Apoquel" inside the PDF.
  6. The assistant answers with a working link to the document's page.
  7. The dashboard shows recent documents.
- **Duplicates:** an identical second upload is flagged. The comparison screen works, and "Keep both" keeps both.
- **Privacy:** another household gets "not found" for the document, its file, its page pictures, the search, and the chat.
- **Phone app:** the iPhone and Android bundles build, and TypeScript passes.
- **No secrets leak:** no keys or secret names appear in the website code that browsers download.

## 3. What was tested

| Suite | Count | New in Phase 3 |
|---|---|---|
| Database security (pgTAP) | 125 (was 93) | 32 tests covering:<ul><li>cross-household blocks for documents, uploads, extractions, confirmed details and search</li><li>view-only members and sitters, and the allowed status changes</li><li>AI readings can't be written or edited by people</li><li>review decisions only as yourself</li><li>job queue and allowances out of reach</li><li>monthly limit stops at the cap</li><li>private assistant chats, and the audit trail</li></ul> |
| Shared logic (unit) | 46 (was 33) | <ul><li>US date, money and weight reading</li><li>upload, list and review rules</li><li>confidence labels</li><li>emergency and dosing detection</li><li>medical-advice red flags in answers</li><li>hidden-instruction detection</li></ul> |
| Design tokens (unit) | 28 | — |
| API integration | 62 (was 40) | 22 tests:<ul><li>pieces and resume; file type, size and HEIC messages</li><li>scan to PDF with location data removed; page pictures and thumbnails</li><li>cross-household blocks</li><li>rename, labels, filters, sorting, paging, archive, delete only with confirmation, upload history</li><li>exact and same-picture duplicates</li><li>consent; background reading; text-only sent to the AI with no personal details</li><li>never-inferred due dates, reworded doses, wrong totals, wrong pet name, hidden instructions; stronger-model second reading</li><li>retries then clear failure with the read given back; cancel</li><li>Free allowance; PawPilot's own spending cut-off; OpenAI's own spending limit</li><li>scheduler secret; expired-upload clean-up</li><li>review saves only decided values (weight and clinic applied, the rest kept); bad corrections refused</li><li>assistant citations, private chats, emergency and dosing safety, consent and question limit</li></ul> |
| Website end-to-end (Playwright) | 64 (32 desktop + 32 phone-size; was 60) | <ul><li>Upload → AI → review → confirm → assistant journey</li><li>Duplicates and cross-household privacy</li><li>Accessibility checks on the Inbox, document, review, compare and assistant pages</li></ul> |
| Mobile | compile check | iOS + Android bundles build; TypeScript passes |

## 4. Test results
**All 325 automated tests pass** (125 + 46 + 28 + 62 + 64). Formatting, type checks and lint are clean.

Bugs found by the tests and fixed:
- The assistant's keyword search needed every word of the question to match, so "When was the rabies shot?" found nothing. It now ranks passages by how many words match.
- PDF pages couldn't be drawn in the production build: a font folder path broke once bundled.
- The assistant page could crash after the first answer, because a screen effect returned a value React didn't expect.
- Search vectors failed to save when a token count wasn't a whole number.
- Assistant chats couldn't update their "last used" time because of a permission gap.

## 5. What remains incomplete (honestly)
- **The real AI has not been run.** There is no OpenAI key yet, so every AI test used a stand-in that I wrote; it lives only in the test folders and is never deployed. The real request code is in place and follows OpenAI's published format, but:
  - **reading accuracy on real vet paperwork is unmeasured**, and
  - the assistant's answer quality is untested.

  The planned evaluation set (anonymized real documents plus "trick" documents) needs your key and sample documents. Until a key is added, the app says plainly "AI reading isn't set up yet", and uploads, search, preview and everything else still work.
- **Still not run against a real Supabase project or on a real phone.** This includes the camera scan, file picker, sharing and streaming on the phones.
- **The once-a-minute background scheduler** is only needed once the site is deployed; setup steps are in `SERVICES_AND_COSTS.md` step 5. Locally and in tests, work starts right after each upload.
- **Reminders from confirmed due dates and follow-ups** come in Phase 4. The confirmed values are kept for that.
- **Splitting one invoice across two pets** comes with expenses in Phase 6.
- **Malware scanning** stays a Phase 10 decision (D-051).
- **Sentry** is still blocked on an account.
- **Smaller limitations:**
  - The website doesn't accept iPhone HEIC photos; the phone app converts them.
  - The phone Inbox has no date-range filter. The website has it, and the phone has search, a "To review" view and Archived.

## 6. Known bugs
None known.

## 7. Accounts / credentials needed from you
1. **GitHub, Supabase and Expo** (all free). Same as before; these let me verify sign-in, storage and the phone app for real.
2. **OpenAI** — this switches the AI on. Click-by-click steps are in `SERVICES_AND_COSTS.md` step 4:
   - Prepaid **$10**, with auto-recharge off.
   - A hard spending limit of **$10/month** on both the project and the organization.
   - A server-only key, which you put in a file on your computer (never in chat).
3. **3–10 sample documents** with names, addresses, phone numbers and card numbers blacked out. A mix helps: invoice, vaccine certificate, prescription, discharge summary, lab result, and one phone photo.

## 8. Expected cost
**$0 so far.**

With OpenAI connected, development use should be **well under $10/month**:
- About $0.001–$0.01 per document read.
- About $0.001 per question.
- Capped by OpenAI's hard limit and PawPilot's own $5/day and $10/month cut-offs.

Nothing is charged until you add the key, and nothing has been deployed publicly.

## 9. Next milestone — Phase 4: Health & care
- **Health records:**
  - A health timeline that shows where each entry came from.
  - Medications, with doses exactly as written, schedules, refills and a log of each dose.
  - Vaccinations and preventive care.
  - Importing the medications and vaccinations you already confirmed from documents.
- **Calendar and reminders:**
  - Appointments and a calendar with day, week and month views.
  - Reminders with quiet hours, snooze and missed-dose tracking, safe across daylight-saving changes.
  - A notification center.
  - Phone push notifications and email.

Phase 4 needs:
- Apple Developer ($99/year) to test iPhone push and Sign in with Apple on a device.
- A free Firebase project for Android push.
- An email service plus a domain (or test mode for now).

I'll ask before anything that costs money.
