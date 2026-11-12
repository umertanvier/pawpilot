# PawPilot — Database Design (PostgreSQL / Supabase)

> **Status:** Phase 0 draft for owner review · **Date:** 2026-11-12
> All 49 entities named in the master command are included (marked **[R#]** with their number), plus supporting tables marked **[+]**. Phase 1 turns this into numbered SQL migrations in `supabase/migrations/`.

---

## 0. Plain-English summary

The database is a set of tables, like spreadsheets that reference each other. The key ideas:

- A **household** is the "tenant" — the walled garden. Every pet belongs to one household, and almost every row in the database carries a `household_id`, so the database can always answer "is this person allowed into this household?"
- **People** (profiles) join households through **memberships** with a role, and get **per-pet permissions**.
- **Documents** are stored privately; **AI extractions** are stored *separately* from **confirmed records**, so unconfirmed AI output can never quietly become medical fact.
- **Reminders** describe repeating schedules; **occurrences** are the individual "8:00 AM Tuesday dose" items people tick off.
- Deleting things is real deletion (with a safety grace period for whole accounts), except where history matters (archived pets, discontinued medications, audit logs).

---

## 1. Global conventions

| Convention | Rule |
|---|---|
| Primary keys | `id uuid primary key default gen_random_uuid()` (UUIDs are not guessable; authorization still never relies on that) |
| Tenant key | `household_id uuid not null references households(id) on delete cascade` on every household-owned table (denormalized for fast, simple RLS) |
| Pet key | `pet_id uuid references pets(id) on delete cascade` where pet-scoped; a trigger enforces `pets.household_id = row.household_id` |
| Timestamps | `created_at timestamptz not null default now()`; `updated_at timestamptz not null default now()` maintained by trigger `pp_set_updated_at()` on mutable tables |
| Time zones | Instants stored as `timestamptz` (UTC). Recurring local times stored as `local_time time` + `timezone text` (IANA, e.g. `America/Chicago`) — never as fixed UTC offsets. Pure dates (`date_of_birth`, `administered_on`) stored as `date`. |
| Money | `amount_cents bigint` + `currency char(3) default 'USD'` (never floating point) |
| Authorship | `created_by uuid references profiles(id) on delete set null`, `updated_by` likewise |
| Provenance | `provenance pp_provenance` enum: `owner_entered`, `document_confirmed`, `ai_unconfirmed`, `system` + `source_document_id` FK where applicable |
| Enums | Postgres enums for stable sets (listed in §2); text + check constraint for sets likely to grow |
| Soft delete | Only where justified: `archived_at` on pets, documents, medications (discontinued), households (pending deletion). Everything else is hard-deleted. |
| RLS | **Enabled on every table** in `public`. Default deny. Policies use helper functions (§5). Service role used only server-side. |
| Naming | snake_case, plural table names, `pp_` prefix for custom functions/types |
| Search | `search_tsv tsvector generated always as (...) stored` + GIN index on searchable tables |

---

## 2. Enums

```sql
pp_household_role:      owner | family | caregiver | sitter
pp_member_status:       active | removed
pp_invitation_status:   pending | accepted | expired | revoked | declined
pp_species:             dog | cat
pp_sex:                 male | female | unknown
pp_neuter_status:       spayed | neutered | intact | unknown
pp_weight_unit:         lb | kg
pp_provenance:          owner_entered | document_confirmed | ai_unconfirmed | system
pp_document_status:     uploaded | queued | processing | review_required | confirmed | failed | archived | cancelled
pp_document_type:       vet_invoice | vet_estimate | vaccination_certificate | prescription | discharge_summary |
                        lab_report | blood_test | imaging | treatment_plan | medication_instructions |
                        preventive_care_record | insurance_policy_document | insurance_claim_document |
                        visit_summary | adoption_record | other
pp_field_review_state:  pending | confirmed | corrected | rejected
pp_health_record_type:  vet_visit | vaccination | medication | treatment | procedure | surgery | lab_report |
                        weight | allergy | observation | follow_up | other
pp_med_status:          active | completed | discontinued
pp_admin_status:        given | skipped                  -- medication administration (separate from reminder status)
pp_occurrence_status:   scheduled | notified | acknowledged | completed | skipped | unanswered | cancelled
pp_delivery_status:     queued | sent | delivered | failed | suppressed_quiet_hours | suppressed_pref | deduplicated
pp_channel:             push | email | in_app
pp_notification_category: medication | appointment | vaccination | preventive_care | caregiver_task | missed_task |
                        household_invitation | sitter_access | document_processing | account | subscription
pp_task_type:           feeding | medication | grooming | walking | appointment | preventive_care | sitter_duty | custom
pp_expense_kind:        actual | estimated
pp_claim_status:        draft | submitted | in_review | approved | partially_approved | denied | paid | closed
pp_application_status:  saved | preparing | submitted | in_review | approved | denied | funds_received | closed
pp_share_kind:          health_passport | handover_report | lost_pet_pack | vet_visit_prep | emergency_card
pp_report_kind:         vet_visit_prep | health_passport | emergency_card | handover_report | lost_pet_pack |
                        claim_pack | assistance_application_pack | expense_report | adherence_report |
                        timeline_export | data_export
pp_plan_code:           free | plus | family
pp_sub_status:          active | trialing | in_grace_period | in_billing_retry | cancelled_active | expired | paused | refunded
pp_store:               app_store | play_store | web_paddle | web_stripe | promotional
pp_life_stage:          puppy | adult_dog | senior_dog | kitten | adult_cat | senior_cat
pp_support_type:        contact | bug_report | feedback | account_deletion_help | billing
```

---

## 3. Entity-relationship overview

```
auth.users 1─1 profiles ─┬─< household_members >─ households ─┬─< pets ─┬─< pet_documents ─< document_extractions ─< extraction_review_events
                         │        │                            │         │        └─< document_chunks, document_duplicates
                         │        └─< pet_permissions >────────┘         ├─< health_records ─< health_record_revisions
                         │        └─< sitter_access ─< sitter_instructions├─< weight_measurements
                         ├─< household_invitations                       ├─< medications ─< medication_schedules ─(reminder)
                         ├─< push_tokens                                 │        └─< medication_logs
                         ├─ user_notification_preferences                ├─< vaccinations, preventive_care ─(reminder)
                         ├─< notifications ─< notification_deliveries    ├─< appointments, calendar_events
                         └─< assistant_conversations ─< assistant_messages├─< care_tasks ─< task_assignments, task_completions
                                                                          ├─< expenses ─ expense_categories
                                                                          ├─< insurance_policies ─< insurance_claims ─< claim_documents
                                                                          ├─< vet_estimates ─< vet_estimate_items, vet_bill_analyses
                                                                          ├─< estimate_comparisons, vet_question_lists
                                                                          ├─< assistance_applications ─< assistance_application_documents
                                                                          ├─ emergency_cards, health_passports, care_handover_reports,
                                                                          │  vet_visit_preps, lost_pet_packs → share_links, generated_reports
                                                                          ├─< cost_forecasts ─< cost_forecast_items
                                                                          └─< life_stage_checklists ─< checklist_items
reminders ─< reminder_occurrences  (polymorphic source: medication_schedule | preventive_care | care_task | appointment | calendar_event | vaccination | checklist_item | assistance_application | insurance_policy | custom)
financial_assistance_programs (global, admin-curated) ─< program_service_areas ; zip_codes (reference)
households 1─1 subscriptions ─< subscription_entitlements ; plan_definitions (global config)
audit_logs, ai_usage_logs, usage_counters, support_requests, account_deletion_requests, data_export_jobs, share_link_accesses
```

---

## 4. Tables

Legend for each table: **Owner** = tenant boundary · **Delete** = deletion behavior · **RLS** = summary (full matrix in `SECURITY_PLAN.md` §4).

### 4.1 Identity & households

#### `profiles` [R1]
One row per auth user (created by trigger on `auth.users` insert).
```
id                 uuid PK  references auth.users(id) on delete cascade
full_name          text     not null default ''        check (length <= 120)
display_name       text     null
email              citext   not null unique            -- mirrored from auth for display/invites
phone              text     null                       -- E.164, optional, used on emergency cards only if user opts in
avatar_path        text     null                       -- storage path in private 'avatars' bucket
timezone           text     not null default 'America/New_York'   -- IANA, validated against pg_timezone_names
weight_unit        pp_weight_unit not null default 'lb'
date_format        text     not null default 'MM/DD/YYYY'
zip_code           text     null   check (zip_code ~ '^\d{5}$')
onboarding_state   jsonb    not null default '{}'      -- {pet_added, records_uploaded, reminders_set, invited, explained, dismissed}
privacy_prefs      jsonb    not null default '{}'      -- {ai_processing_consent_at, marketing_email_opt_in, analytics_opt_in}
last_reauth_at     timestamptz null                    -- set by re-auth endpoint
deactivated_at     timestamptz null                    -- set when deletion requested
created_at, updated_at
```
Indexes: unique(email). **Delete:** cascades from `auth.users`; FKs elsewhere `on delete set null` for authorship. **RLS:** user reads/updates own row; household co-members can read `full_name, display_name, avatar_path` via view `household_member_profiles_v` (no email/phone unless the person is the owner or the field is shared on a card).

#### `households` [R2]
```
id                 uuid PK
name               text not null check (length between 1 and 80)   -- "The Garcia Home"
owner_id           uuid not null references profiles(id) on delete restrict  -- owner deletion handled by workflow
timezone           text not null default 'America/New_York'
deletion_scheduled_at timestamptz null
created_at, updated_at
```
Index: (owner_id). **Delete:** hard delete cascades to all household data; storage purge job deletes `household/{id}/` prefix. **RLS:** members read; owner updates; insert via `create_household()` RPC only.

#### `household_members` [R3]
```
id              uuid PK
household_id    uuid not null FK households on delete cascade
user_id         uuid not null FK profiles on delete cascade
role            pp_household_role not null
status          pp_member_status not null default 'active'
permissions_template text null       -- name of template applied (for UI)
invited_by      uuid null FK profiles on delete set null
joined_at       timestamptz not null default now()
removed_at      timestamptz null
removed_by      uuid null FK profiles on delete set null
created_at, updated_at
UNIQUE (household_id, user_id)
partial UNIQUE (household_id) where role = 'owner' and status = 'active'   -- exactly one active owner
```
Indexes: (user_id, status), (household_id, status). **Delete:** member removal = status `removed` (keeps history for audit/assignments) + `pet_permissions` rows deleted. **RLS:** members read members of their households; only owner (or member with `can_invite` for invites) changes roles via API.

#### `household_invitations` [R4]
```
id              uuid PK
household_id    uuid not null FK on delete cascade
email           citext not null
role            pp_household_role not null check (role <> 'owner')
pet_scope       jsonb not null          -- [{pet_id, permissions:{...}}] applied on acceptance
sitter_window   tstzrange null          -- required when role = 'sitter'
token_hash      bytea not null unique   -- sha256 of random token; raw token only in the email link
status          pp_invitation_status not null default 'pending'
expires_at      timestamptz not null    -- default now() + 7 days
invited_by      uuid null FK profiles on delete set null
accepted_by     uuid null FK profiles on delete set null
accepted_at, revoked_at, revoked_by
created_at, updated_at
partial UNIQUE (household_id, email) where status = 'pending'
```
**Acceptance** via `accept_invitation(token)` SECURITY DEFINER RPC: verifies hash, status pending, `now() < expires_at`, invited email = caller's verified email, plan member limit; creates member + permissions (+ sitter_access) atomically. **RLS:** owner/inviters read; invitee reads only through the RPC.

#### `pet_permissions` [R6]
```
id                    uuid PK
household_id          uuid not null FK on delete cascade
pet_id                uuid not null FK pets on delete cascade
member_id             uuid not null FK household_members on delete cascade
can_view              boolean not null default true
can_view_health       boolean not null default false
can_view_documents    boolean not null default false
can_manage_documents  boolean not null default false
can_edit_records      boolean not null default false
can_complete_tasks    boolean not null default true
can_view_expenses     boolean not null default false
can_manage_expenses   boolean not null default false
can_view_insurance    boolean not null default false
can_manage_sharing    boolean not null default false
can_invite            boolean not null default false
created_at, updated_at
UNIQUE (pet_id, member_id)
check: can_manage_documents → can_view_documents; can_manage_expenses → can_view_expenses
```
Owner has implicit full permissions (no rows needed). **RLS:** owner manages; a member reads own rows.

#### `sitter_access` [R23]
```
id              uuid PK
household_id    uuid not null FK on delete cascade
member_id       uuid not null FK household_members on delete cascade   -- role must be 'sitter'
starts_at       timestamptz not null
expires_at      timestamptz not null  check (expires_at > starts_at)
visible_sections jsonb not null       -- {photos, feeding, medications, tasks, emergency, vet_contacts, owner_contacts, health_notes}
revoked_at      timestamptz null
revoked_by      uuid null FK profiles on delete set null
expired_processed_at timestamptz null -- set by cron when expiry events/notifications were emitted
created_by, created_at, updated_at
```
Index: (member_id), (expires_at) where revoked_at is null. **Enforcement:** `pp_has_pet_perm()` requires `now() >= starts_at and now() < expires_at and revoked_at is null` for sitters. Sitter pet coverage = their `pet_permissions` rows.

#### `sitter_instructions` [R24]
```
id              uuid PK
household_id    uuid not null FK on delete cascade
sitter_access_id uuid not null FK sitter_access on delete cascade
pet_id          uuid not null FK pets on delete cascade
feeding_instructions    text null  (≤ 4000)
medication_instructions text null  (≤ 4000)
care_notes              text null  (≤ 4000)
emergency_contacts      jsonb not null default '[]'   -- [{name, relation, phone, email}]
vet_details_override    jsonb null
owner_contact           jsonb not null                -- what the owner chose to show
created_at, updated_at
UNIQUE (sitter_access_id, pet_id)
```

#### `contacts` [+]
Reusable contacts for vets, emergency vets, pharmacies, groomers, insurers, emergency people.
```
id, household_id FK cascade
kind            text not null check (kind in ('vet_clinic','emergency_vet','pharmacy','groomer','insurer','emergency_person','other'))
name            text not null, organization text null, phone text null, email citext null,
address         jsonb null, website text null, notes text null, after_hours_phone text null
created_by, created_at, updated_at
```
Index: (household_id, kind). Search tsv on name/organization.

### 4.2 Pets

#### `pets` [R5]
```
id                  uuid PK
household_id        uuid not null FK households on delete cascade
name                text not null check (length between 1 and 60)
species             pp_species not null
breed               text null
date_of_birth       date null
estimated_birth_year_month date null   -- used when DOB unknown ("about 3 years old" → stored as derived month)
age_is_estimated    boolean not null default false
sex                 pp_sex not null default 'unknown'
neuter_status       pp_neuter_status not null default 'unknown'
color               text null
identifying_features text null
microchip_number    text null   check (length <= 32)
adoption_date       date null
photo_path          text null   -- private bucket 'pet-photos'
allergies           text[] not null default '{}'
sensitivities       text[] not null default '{}'
medical_conditions  text[] not null default '{}'     -- owner-entered only
special_care_notes  text null
primary_vet_id      uuid null FK contacts on delete set null
emergency_vet_id    uuid null FK contacts on delete set null
insurance_provider  text null       -- quick field; detailed data in insurance_policies
insurance_policy_summary text null
custom_notes        text null
life_stage_override pp_life_stage null
archived_at         timestamptz null
created_by, updated_by, created_at, updated_at
search_tsv generated
```
Indexes: (household_id) where archived_at is null; GIN(search_tsv). **Delete:** hard delete cascades all pet data; storage purge job for `household/{hid}/pet/{pid}/`. Archive is reversible. **RLS:** read if `pp_has_pet_perm(id,'view')`; insert by owner/family with plan check (API); update if `edit_records`; delete owner only.

#### `weight_measurements` [+]
```
id, household_id, pet_id FK cascade
measured_on date not null, weight numeric(6,2) not null check (> 0 and < 400), unit pp_weight_unit not null
provenance pp_provenance not null, source_document_id uuid null FK pet_documents on delete set null
notes text null, created_by, created_at, updated_at
```
Index: (pet_id, measured_on desc).

### 4.3 Documents & AI extraction

#### `pet_documents` [R7]
```
id                 uuid PK
household_id       uuid not null FK cascade
pet_id             uuid null FK pets on delete cascade        -- null until assigned (multi-pet doc → primary pet + document_pets)
uploaded_by        uuid null FK profiles on delete set null
title              text not null                               -- defaults to original filename, renamable
original_filename  text not null
mime_type          text not null check (mime_type in ('application/pdf','image/jpeg','image/png'))
size_bytes         bigint not null check (size_bytes > 0)
page_count         int null
storage_path       text not null unique                        -- private bucket 'pet-documents'
thumbnail_path     text null
sha256             bytea not null
perceptual_hash    bigint null                                  -- images / first page
text_fingerprint   bytea null                                   -- normalized extracted text hash
document_type      pp_document_type null                        -- AI suggestion until confirmed
type_confirmed     boolean not null default false
document_date      date null                                    -- confirmed value
clinic_contact_id  uuid null FK contacts on delete set null
status             pp_document_status not null default 'uploaded'
status_reason      text null                                    -- plain-English failure reason
processing_attempts int not null default 0
cancel_requested   boolean not null default false
category_tags      text[] not null default '{}'
archived_at        timestamptz null
source             text not null default 'upload' check (source in ('upload','camera_scan','email_forward'))
created_at, updated_at
search_tsv generated (title, original_filename, tags) + extracted text via document_chunks
```
Indexes: (household_id, created_at desc), (pet_id, document_date desc), (household_id, sha256), (status) where status in ('queued','processing'), GIN(search_tsv). **Delete:** hard delete row + storage object (job); records created from it keep data but `source_document_id` → null with "source deleted" note. **RLS:** read if `view_documents`; insert/update/delete if `manage_documents`.

#### `document_pets` [+]
Links a document to additional pets (e.g., one invoice for two cats). `(document_id, pet_id) PK`, household_id.

#### `document_duplicates` [+]
```
id, household_id, document_id FK cascade, matches_document_id FK cascade,
match_kind text check in ('exact_hash','perceptual','text_similar','metadata'), similarity numeric(4,3),
resolution text null check in ('kept_both','removed_new','removed_existing','dismissed'), resolved_by, resolved_at, created_at
UNIQUE(document_id, matches_document_id)
```

#### `document_extractions` [R8]
Immutable versions of AI output. Never edited — corrections are stored as review events.
```
id                 uuid PK
household_id       uuid not null FK cascade
document_id        uuid not null FK pet_documents on delete cascade
version            int not null                     -- 1, 2 (re-run) ...
status             text not null check in ('succeeded','partial','failed')
model_classify     text not null, model_extract text not null, prompt_version text not null
schema_version     text not null
classified_type    pp_document_type null, type_confidence numeric(4,3) null
pet_match          jsonb null       -- {pet_id, confidence, matched_on:"name on document"}
fields             jsonb not null   -- {field_key: {value, verbatim, page, confidence, needs_review, reason}}
line_items         jsonb not null default '[]'      -- invoices/estimates
medications        jsonb not null default '[]'
vaccinations       jsonb not null default '[]'
follow_ups         jsonb not null default '[]'
validation_issues  jsonb not null default '[]'      -- e.g. "Items do not add up to total"
injection_suspected boolean not null default false
error_code         text null, error_message text null
input_tokens int, output_tokens int, cost_estimate_usd numeric(10,6)
created_at
UNIQUE (document_id, version)
```

#### `extraction_review_events` [R9]
Records every confirm/correct/reject and later edits.
```
id, household_id, document_id FK cascade, extraction_id FK cascade
field_path        text not null      -- e.g. 'medications[0].dosage'
action            pp_field_review_state not null
previous_value    jsonb null, new_value jsonb null
reviewer_id       uuid null FK profiles on delete set null
created_at
```
Index: (document_id, created_at).

#### `document_chunks` [+]
Searchable text + embeddings for search and the assistant.
```
id, household_id, document_id FK cascade, pet_id null
chunk_index int, page int null, content text not null, embedding vector(1536) null,
search_tsv generated, created_at
```
Indexes: GIN(search_tsv), HNSW(embedding vector_cosine_ops), (document_id). **RLS:** same as parent document (`view_documents`).

### 4.4 Health

#### `health_records` [R10]
```
id                 uuid PK
household_id, pet_id (not null) FK cascade
record_type        pp_health_record_type not null
occurred_on        date not null
title              text not null
description        text null
notes              text null
provider_contact_id uuid null FK contacts on delete set null
provenance         pp_provenance not null
source_document_id uuid null FK pet_documents on delete set null
details            jsonb not null default '{}'     -- type-specific (lab values summary, procedure name ...)
created_by, updated_by, created_at, updated_at
search_tsv generated
```
Indexes: (pet_id, occurred_on desc), (household_id, record_type), GIN(search_tsv). **Delete:** hard; revisions cascade. **RLS:** read `view_health`; write `edit_records`.

#### `health_record_revisions` [+]
Edit history: `id, household_id, health_record_id FK cascade, changed_by, changed_at, changes jsonb ({field:{from,to}})`. Written by trigger.

#### `medications` [R11]
```
id, household_id, pet_id FK cascade
name               text not null
dosage_text        text not null      -- verbatim, never computed
frequency_text     text not null      -- verbatim
start_date         date null, end_date date null   check (end_date is null or end_date >= start_date)
instructions       text null
prescribing_vet_contact_id uuid null FK contacts on delete set null
prescribing_vet_name text null
notes              text null
prescription_document_id uuid null FK pet_documents on delete set null
refill_quantity    text null, refills_remaining int null, pharmacy_contact_id uuid null,
refill_due_on      date null, refill_reminder_days_before int null
status             pp_med_status not null default 'active'
discontinued_at timestamptz null, discontinued_reason text null
provenance, source_document_id
created_by, updated_by, created_at, updated_at
```
Index: (pet_id, status). **Delete:** "Discontinue" is the normal path (keeps history); hard delete allowed for mistakes (cascades schedules/logs) with confirmation.

#### `medication_schedules` [R12]
```
id, household_id, medication_id FK cascade, pet_id
times_of_day       time[] not null           -- e.g. {08:00, 20:00}
rrule              text not null             -- e.g. FREQ=DAILY;INTERVAL=1  (owner-chosen)
timezone           text not null
starts_on date not null, ends_on date null
assigned_member_ids uuid[] not null default '{}'
reminder_id        uuid not null FK reminders on delete cascade
active boolean not null default true
created_at, updated_at
```

#### `medication_logs` [R13]
Administration records — **separate from reminder status**.
```
id, household_id, pet_id, medication_id FK cascade
occurrence_id      uuid null FK reminder_occurrences on delete set null   -- null for ad-hoc logs
status             pp_admin_status not null          -- given | skipped
administered_at    timestamptz not null default now()
logged_by          uuid null FK profiles on delete set null
note               text null, skip_reason text null
created_at
UNIQUE (occurrence_id) where occurrence_id is not null   -- one administration record per scheduled dose
```
Index: (medication_id, administered_at desc).

#### `refill_events` [+]
`id, household_id, medication_id FK cascade, refilled_on date, quantity text, pharmacy_contact_id, cost_cents, expense_id null FK expenses, notes, created_by, created_at` — feeds adherence "refill history".

#### `vaccinations` [R14]
```
id, household_id, pet_id FK cascade
vaccine_name       text not null
administered_on    date not null
next_due_on        date null        -- only owner-entered or confirmed from a document; never computed
next_due_provenance pp_provenance null
clinic_contact_id  uuid null FK contacts on delete set null
lot_number         text null, notes text null
provenance, source_document_id
reminder_id        uuid null FK reminders on delete set null
created_by, updated_by, created_at, updated_at
```
Index: (pet_id, administered_on desc), (household_id, next_due_on).

#### `preventive_care` [R15]
```
id, household_id, pet_id FK cascade
care_type          text not null check in ('flea','tick','heartworm','grooming','dental','checkup','custom')
title              text not null, product_name text null
rrule              text null, timezone text not null, local_time time null
next_due_on        date null        -- owner-set
last_completed_on  date null
reminder_id        uuid null FK reminders on delete set null
attachment_document_id uuid null FK pet_documents on delete set null
notes text null, active boolean default true
created_by, created_at, updated_at
```

### 4.5 Scheduling, calendar, notifications

#### `appointments` [R16]
```
id, household_id, pet_id FK cascade
kind               text not null check in ('vet','grooming','other')
title              text not null
starts_at          timestamptz not null, ends_at timestamptz null, timezone text not null
provider_contact_id uuid null FK contacts on delete set null
location           text null, reason text null, notes text null
status             text not null default 'scheduled' check in ('scheduled','completed','cancelled','missed')
assigned_member_ids uuid[] default '{}'
reminder_id        uuid null FK reminders on delete set null
rrule              text null           -- rare recurring appointments
source_document_id uuid null, provenance
created_by, created_at, updated_at
```
Index: (household_id, starts_at), (pet_id, starts_at).

#### `calendar_events` [R17]
Owner-created custom events and sitter windows; the full calendar is the view `calendar_feed_v` (union of appointments, medication occurrences, vaccination due dates, preventive care occurrences, task occurrences, sitter windows, calendar_events).
```
id, household_id, pet_id null FK cascade
event_type         text not null check in ('custom','grooming','sitter_assignment','reminder')
title, description
starts_at timestamptz, ends_at timestamptz null, all_day boolean default false, timezone text not null
rrule              text null, exdates timestamptz[] default '{}'
parent_event_id    uuid null FK calendar_events on delete cascade   -- split for "this and following" edits
status             text default 'scheduled' check in ('scheduled','completed','cancelled')
assigned_member_ids uuid[] default '{}'
reminder_id uuid null
created_by, created_at, updated_at
```

#### `calendar_feeds` [+]
Private ICS subscription per user: `id, user_id FK cascade, household_id, token_hash bytea unique, filters jsonb, revoked_at, created_at, last_accessed_at`.

#### `reminders` [R18]
The scheduling engine definition.
```
id, household_id, pet_id null FK cascade
source_type        text not null check in ('medication_schedule','preventive_care','care_task','appointment',
                     'calendar_event','vaccination_due','refill','checklist_item','assistance_followup',
                     'insurance_renewal','custom')
source_id          uuid null
category           pp_notification_category not null
title              text not null, body text null
rrule              text null            -- null = one-off
local_time         time null, timezone text not null
dtstart            timestamptz not null, until timestamptz null
lead_minutes       int[] not null default '{0}'   -- e.g. {1440, 60} = 1 day before and 1 hour before
recipients         uuid[] not null default '{}'   -- member ids; empty = owner + assignees
active             boolean not null default true
materialized_until timestamptz null
created_by, created_at, updated_at
```
Index: (active, materialized_until), (source_type, source_id).

#### `reminder_occurrences` [+]
Individual scheduled instances (doses, task due times, appointment alerts).
```
id, household_id, reminder_id FK cascade, pet_id null
scheduled_for      timestamptz not null
status             pp_occurrence_status not null default 'scheduled'
snoozed_until      timestamptz null
acknowledged_by    uuid null, acknowledged_at timestamptz null
unanswered_at      timestamptz null
created_at, updated_at
UNIQUE (reminder_id, scheduled_for)        -- prevents duplicate occurrences
```
Index: (status, scheduled_for) where status in ('scheduled','notified'); (household_id, scheduled_for).

#### `notifications` [R19]
In-app notification center rows (one per recipient).
```
id, household_id null, user_id FK profiles cascade
category pp_notification_category not null
title text not null, body text not null, deep_link text null
occurrence_id uuid null FK reminder_occurrences on delete set null
entity_type text null, entity_id uuid null
read_at timestamptz null, archived_at timestamptz null
dedupe_key text not null
created_at
UNIQUE (user_id, dedupe_key)
```
Index: (user_id, created_at desc), (user_id) where read_at is null. **RLS:** user sees own only.

#### `notification_deliveries` [+]
`id, notification_id FK cascade, user_id, channel pp_channel, push_token_id null, status pp_delivery_status, provider_message_id text, error text, attempted_at, delivered_at, created_at` + UNIQUE(notification_id, channel, push_token_id).

#### `push_tokens` [+]
`id, user_id FK cascade, expo_push_token text unique, platform text check in ('ios','android'), device_name text, app_version text, last_seen_at, invalidated_at, created_at`.

#### `user_notification_preferences` [R49]
```
user_id            uuid PK FK profiles cascade
channels           jsonb not null    -- {category: {push:bool, email:bool, in_app:true}}
quiet_hours_start  time null, quiet_hours_end time null
quiet_hours_bypass_categories pp_notification_category[] default '{medication}'
timezone_override  text null
default_lead_minutes jsonb not null default '{}'
missed_followup_minutes int not null default 60
digest_email       text not null default 'off' check in ('off','daily','weekly')
updated_at
```

### 4.6 Tasks & caregivers

#### `care_tasks` [R20]
```
id, household_id, pet_id null FK cascade
task_type pp_task_type not null
title text not null, instructions text null
due_at timestamptz null, rrule text null, timezone text not null, local_time time null
requires_photo_proof boolean not null default false
reminder_id uuid null FK reminders on delete set null
medication_id uuid null FK medications on delete cascade   -- for medication tasks
sitter_access_id uuid null FK sitter_access on delete cascade -- tasks created for a sitter stay
active boolean default true
created_by, created_at, updated_at
```
#### `task_assignments` [R21]
`id, household_id, care_task_id FK cascade, member_id FK household_members cascade, assigned_by, created_at, UNIQUE(care_task_id, member_id)`.

#### `task_completions` [R22]
```
id, household_id, care_task_id FK cascade, occurrence_id null FK reminder_occurrences set null
completed_by uuid null FK profiles set null
status text not null check in ('completed','skipped')
completed_at timestamptz not null default now()
note text null, photo_path text null       -- private bucket 'task-photos'
created_at
UNIQUE(occurrence_id) where occurrence_id is not null
```
Responsibility matrix = view `responsibility_matrix_v` over care_tasks × task_assignments × occurrences.

### 4.7 Money: Pet Wallet, insurance, Vet Bill Rescue

#### `expense_categories` [R26]
`id, household_id null (null = built-in system category), name text, slug text, icon text, is_system boolean, archived_at, created_at` + UNIQUE(household_id, slug). Seeded system categories: vet_visits, medication, food, grooming, insurance_premiums, supplies, preventive_care, emergency_care.

#### `expenses` [R25]
```
id, household_id, pet_id null FK cascade (null = shared across pets)
kind pp_expense_kind not null default 'actual'
amount_cents bigint not null check (amount_cents >= 0), currency char(3) default 'USD'
spent_on date not null
category_id uuid not null FK expense_categories on delete restrict
provider text null, description text null, payment_notes text null
receipt_document_id uuid null FK pet_documents set null
vet_estimate_id uuid null FK vet_estimates set null
provenance, source_document_id
created_by, created_at, updated_at, search_tsv
```
Indexes: (household_id, spent_on desc), (pet_id, spent_on), (category_id). **RLS:** read `view_expenses`; write `manage_expenses`.

#### `insurance_policies` [R27]
```
id, household_id, pet_id FK cascade
insurer_name text not null, insurer_contact_id null, policy_number text null (encrypted at rest via pgsodium/Vault column? → see SECURITY_PLAN)
start_date date, renewal_date date, premium_cents bigint, premium_interval text check in ('monthly','annual')
deductible_cents bigint, deductible_type text, reimbursement_rate_pct numeric(5,2), annual_limit_cents bigint
coverage_details text, reimbursement_info text, notes text
related_document_ids uuid[] default '{}'
renewal_reminder_id uuid null
created_by, created_at, updated_at
```
#### `insurance_claims` [R28]
```
id, household_id, pet_id, policy_id FK insurance_policies on delete set null
claim_reference text null, claim_date date, incident_date date null
claimed_amount_cents bigint, reimbursed_amount_cents bigint null
status pp_claim_status not null default 'draft', status_updated_at
notes text, claim_pack_report_id uuid null FK generated_reports set null
created_by, created_at, updated_at
```
#### `claim_documents` [R29]
`id, household_id, claim_id FK cascade, document_id FK pet_documents cascade, role text check in ('invoice','medical_record','prescription','other'), sort_order int, checklist_done boolean, created_at, UNIQUE(claim_id, document_id)`.

#### `vet_estimates` [R30]
```
id, household_id, pet_id FK cascade
doc_kind text not null check in ('estimate','itemized_bill','final_invoice','treatment_breakdown')
document_id uuid null FK pet_documents set null
clinic_contact_id null, clinic_name text, document_date date
subtotal_cents, tax_cents, fees_cents, discount_cents, total_cents bigint
total_low_cents, total_high_cents bigint null   -- estimate ranges
payment_terms text null
confirmed boolean not null default false, confirmed_by, confirmed_at
related_estimate_id uuid null FK vet_estimates set null   -- final invoice ↔ original estimate
created_by, created_at, updated_at
```
#### `vet_estimate_items` [R31]
```
id, household_id, estimate_id FK cascade
line_no int, description_verbatim text not null, category text check in
  ('exam_consult','diagnostics_lab','imaging','procedure','surgery','anesthesia','hospitalization','medication',
   'supplies','fee','tax','discount','other')
quantity numeric(10,2), unit_price_cents bigint, amount_cents bigint, amount_low_cents, amount_high_cents
is_optional boolean null, is_declined boolean null
provenance, confidence numeric(4,3) null
created_at
```
#### `vet_bill_analyses` [R32]
AI explanation output (stored, regenerable).
```
id, household_id, estimate_id FK cascade
model text, prompt_version text
item_explanations jsonb   -- [{item_id, plain_english, unclear:boolean, question_suggestion}]
unclear_items jsonb, possible_duplicates jsonb, estimate_vs_invoice_diff jsonb
safety_flags jsonb        -- e.g. urgent wording detected
created_by, created_at
```
#### `estimate_comparisons` [R33]
`id, household_id, pet_id, title, estimate_ids uuid[] not null check (cardinality between 2 and 4), aligned_rows jsonb, notes text, created_by, created_at, updated_at`.

#### `vet_question_lists` [+]
`id, household_id, pet_id, context_type text check in ('estimate','comparison','appointment','general'), context_id uuid null, questions jsonb ([{text, source:'ai'|'owner', answered, answer_note}]), created_by, created_at, updated_at`.

#### `financial_assistance_programs` [R34]
Global, admin-curated directory (not household data).
```
id uuid PK
name text not null, organization text not null
program_type text check in ('nonprofit_assistance','emergency_assistance','low_cost_clinic','teaching_hospital',
                             'payment_plan_clinic','breed_specific','condition_specific','local_resource','other')
description text not null
website_url text not null, application_url text null
phone text null, email text null, address jsonb null
coverage_scope text check in ('national','state','regional','local')
eligibility text null, application_requirements text null, species text[] default '{dog,cat}'
source_urls text[] not null check (cardinality(source_urls) >= 1)
last_verified_at timestamptz not null, verified_by uuid null
status text not null default 'active' check in ('active','paused','unverified','retired')
created_at, updated_at, search_tsv
```
#### `program_service_areas` [+]
`id, program_id FK cascade, state char(2) null, zip3 char(3) null, zip5 char(5) null, center geography(Point) null, radius_miles int null`.
#### `zip_codes` [+]
Reference table: `zip char(5) PK, state char(2), city text, county text, latitude, longitude` (loaded from a public-domain dataset — see SERVICES_AND_COSTS).
#### `assistance_applications` [R35]
```
id, household_id, pet_id null, program_id null FK financial_assistance_programs set null
program_snapshot jsonb not null      -- name/contact/requirements as saved (survives program edits)
status pp_application_status not null default 'saved'
checklist jsonb not null default '[]'
applied_on date null, decision_on date null, follow_up_on date null
amount_requested_cents, amount_received_cents bigint null
contact_name, contact_phone, contact_email, notes text
follow_up_reminder_id uuid null
created_by, created_at, updated_at
```
#### `assistance_application_documents` [R36]
`id, household_id, application_id FK cascade, document_id FK pet_documents cascade, role text check in ('invoice','estimate','medical_record','income_proof','other'), sort_order, created_at, UNIQUE(application_id, document_id)`.

#### `vet_cost_cases` [+] (financial planning, M24-G)
`id, household_id, pet_id, title, estimate_id null, final_invoice_id null, insurance_claim_id null, assistance_application_id null, manual_adjustments jsonb, created_at, updated_at` — out-of-pocket = actual billed − reimbursement (owner-entered) − assistance received, with each value's provenance shown.

#### `cost_forecasts` [R41]
`id, household_id, pet_id null, name, horizon_months int default 12, created_by, created_at, updated_at`.
#### `cost_forecast_items` [+]
`id, forecast_id FK cascade, household_id, category_id, label, amount_cents, frequency text check in ('once','weekly','monthly','quarterly','yearly'), starts_on, ends_on null, source text check in ('owner','recurring_expense','medication','insurance_premium','known_upcoming')`.

### 4.8 Reports, sharing, cards

#### `generated_reports` [+]
Every generated PDF/CSV export.
`id, household_id, pet_id null, kind pp_report_kind, storage_path text, options jsonb, page_count, size_bytes, created_by, created_at, expires_at (default +30 days; purge job)`.

#### `vet_visit_preps` [+] (M13)
`id, household_id, pet_id, appointment_id null, sections jsonb (included flags + edited text), questions jsonb, document_ids uuid[], last_report_id null, created_by, created_at, updated_at`.

#### `health_passports` [R37]
`id, household_id, pet_id FK cascade, included_sections jsonb not null, included_document_ids uuid[] default '{}', last_report_id null, created_by, created_at, updated_at`.

#### `emergency_cards` [R39]
```
id, household_id, pet_id FK cascade UNIQUE
emergency_contacts jsonb not null default '[]'
show_owner_phone boolean default true
important_notes text null
include_current_meds boolean default true, include_allergies boolean default true
content_updated_at timestamptz not null default now()   -- the "last updated" shown on card (updated by triggers on meds/allergies/contacts)
created_at, updated_at
```
#### `care_handover_reports` [R40]
`id, household_id, title, pet_ids uuid[] not null, sections jsonb (selected + edited text), sitter_access_id null, valid_until timestamptz null, last_report_id null, created_by, created_at, updated_at`.

#### `lost_pet_packs` [+] (M23)
`id, household_id, pet_id FK cascade, identifying_info text, contact_options jsonb (which contacts shown), photo_paths text[], last_report_id null, created_by, created_at, updated_at`.

#### `share_links` [R38]
```
id, household_id
kind pp_share_kind not null, subject_id uuid not null          -- passport / handover / lost pack / prep / card id
token_hash bytea not null unique
passcode_hash text null                                        -- optional
snapshot jsonb not null                                        -- frozen content shown to viewer
document_ids uuid[] not null default '{}'
allow_downloads boolean not null default false
expires_at timestamptz not null
revoked_at timestamptz null, revoked_by
access_count int not null default 0, last_accessed_at
created_by, created_at
check (expires_at <= created_at + interval '90 days')
```
Index: (household_id, created_at desc), (expires_at) where revoked_at is null.
#### `share_link_accesses` [+]
`id, share_link_id FK cascade, accessed_at, ip_prefix text (truncated), user_agent_family text, outcome text check in ('ok','expired','revoked','bad_passcode')`.

### 4.9 Checklists

#### `checklist_templates` / `checklist_template_items` [+]
Global, admin-maintained content: `template(id, life_stage pp_life_stage, version, title, disclaimer)`, `item(id, template_id, sort_order, title, description, category)`.
#### `life_stage_checklists` [R42]
`id, household_id, pet_id FK cascade, template_id, life_stage, template_version, created_at, updated_at, UNIQUE(pet_id, life_stage)`.
#### `checklist_items` [R43]
`id, household_id, checklist_id FK cascade, template_item_id null, title, description, sort_order, completed_at, completed_by, hidden_at, note text, reminder_id null, created_at, updated_at`.

### 4.10 Assistant

#### `assistant_conversations` [+] / `assistant_messages` [+]
`conversation(id, household_id, user_id, pet_id null, title, created_at, updated_at)`; `message(id, conversation_id FK cascade, role text check in ('user','assistant'), content text, citations jsonb, safety jsonb, ai_usage_log_id null, created_at)`. RLS: only the user who owns the conversation (household owner cannot read other members' chats).

### 4.11 Audit, subscriptions, usage, support, account lifecycle

#### `audit_logs` [R44]
```
id bigint generated always as identity PK
household_id uuid null FK households on delete cascade
actor_id uuid null FK profiles on delete set null
actor_label text not null            -- "Maria G." / "Pet sitter" / "System" / "Deleted user"
action text not null                 -- 'document.uploaded', 'medication.dose_given', 'sitter_access.revoked' ...
entity_type text not null, entity_id uuid null, pet_id uuid null
details jsonb not null default '{}'  -- field NAMES changed, counts; never passwords, tokens, document text, full values of sensitive fields
created_at timestamptz not null default now()
```
Indexes: (household_id, created_at desc), (entity_type, entity_id). Append-only: no UPDATE/DELETE policies; inserts only via `pp_audit()` SECURITY DEFINER function. **RLS:** owner reads all household entries; members read entries for pets they can view (filtered by category permissions).

#### `plan_definitions` [+]
`code pp_plan_code PK, name, limits jsonb (max_pets, max_members, storage_bytes, ai_extractions_month, ai_messages_month, max_file_mb, max_pages, ...), features jsonb (sitter_mode, insurance, claim_pack, expenses, ...), store_product_ids jsonb, active boolean, updated_at`. Read-only to clients.

#### `subscriptions` [R45]
```
id, household_id FK cascade UNIQUE, purchaser_user_id FK profiles set null
plan_code pp_plan_code not null default 'free'
status pp_sub_status not null default 'active'
store pp_store null, store_product_id text null, billing_period text check in ('monthly','annual')
revenuecat_app_user_id text null, original_transaction_id text null
current_period_start, current_period_end timestamptz, trial_ends_at, grace_period_ends_at, cancel_at_period_end boolean
last_webhook_event_id text null, last_synced_at
created_at, updated_at
```
#### `subscription_entitlements` [R46]
`id, household_id, subscription_id FK cascade, entitlement text (e.g. 'plus','family'), active boolean, expires_at, source_event_id text, updated_at, UNIQUE(subscription_id, entitlement)`.
#### `billing_events` [+]
Raw webhook log (idempotency): `id, provider text, event_id text unique, event_type, payload jsonb (PII minimized), processed_at, error`.

#### `ai_usage_logs` [R47]
`id bigint identity PK, household_id, user_id null, feature text check in ('classify','extract','assistant','bill_explain','compare','questions','nl_search','embedding'), model text, input_tokens, output_tokens, cached_tokens, cost_estimate_usd numeric(10,6), latency_ms, status text, document_id null, created_at` — never stores prompts/document text.
#### `usage_counters` [+]
`household_id, period_month date, metric text, used int, PK(household_id, period_month, metric)` — atomic increments via `pp_consume_quota()`.

#### `support_requests` [R48]
`id, user_id null FK set null, email citext, type pp_support_type, subject, message (≤ 5000), app_platform, app_version, attachment_path null, status text default 'open', created_at, updated_at`.

#### `account_deletion_requests` [+]
`id, user_id FK profiles, requested_at, scheduled_purge_at (requested_at + 7 days), cancelled_at, completed_at, household_actions jsonb (transfer/delete decisions)`.
#### `data_export_jobs` [+]
`id, user_id, status, report_id null FK generated_reports, requested_at, completed_at, error`.
#### `app_admins` [+]
`user_id PK FK profiles cascade, role text check in ('directory_editor','support','superadmin'), created_at` — controls the internal admin screens (assistance directory, checklist templates).

---

## 5. Key database functions (all `SECURITY DEFINER`, `search_path` pinned, tested with pgTAP)

| Function | Purpose |
|---|---|
| `pp_is_household_member(hid)` | active membership check (sitter window-aware) |
| `pp_household_role(hid)` | caller's role |
| `pp_has_pet_perm(pet_id, perm)` | effective permission incl. owner override and sitter time window |
| `pp_has_household_perm(hid, perm)` | for household-level rows without pet (e.g., shared expenses) |
| `create_household(name)` | creates household + owner member + free subscription |
| `accept_invitation(token)` | atomic acceptance with all checks |
| `confirm_extraction(document_id, payload)` | creates records from confirmed fields atomically + audit |
| `pp_consume_quota(hid, metric, amount)` | atomic check-and-increment of plan usage |
| `pp_plan_limit(hid, key)` | reads active plan limits |
| `search_all(q, filters)` | permission-aware unified search (SECURITY INVOKER — runs under RLS) |
| `pp_audit(...)` | append-only audit insert |
| `resolve_share_link(token)` | service-role only; returns snapshot if valid |
| `pp_set_updated_at()` | trigger |
| `pp_enforce_pet_household()` | trigger ensuring pet_id belongs to household_id |

---

## 6. Deletion & retention

| Action | What happens |
|---|---|
| Delete document | Row deleted; storage object deleted by job within 1 hour; derived records keep data, lose link ("source deleted"); extractions/chunks cascade |
| Archive pet | Hidden from default views, reminders paused; fully restorable |
| Delete pet | Requires typing pet name; all pet rows cascade; storage prefix purged; audit entry kept with pet name only |
| Remove member | Membership → removed, permissions deleted, open task assignments unassigned (owner notified), their authorship shown as their name |
| Revoke sitter / share link | `revoked_at` set; effective immediately (checked per request) |
| **Delete account** | Re-auth required → if owner of a household with other active members: must transfer ownership or delete household → account deactivated immediately (sessions revoked, push tokens removed) → **7-day cancellable grace** → purge job deletes profile, owned households (cascade), storage, conversations; authorship columns set null; audit `actor_label` → "Deleted user"; billing_events retained minimal for tax/legal period (no health data). User is told that an App Store / Google Play subscription must be cancelled in the store (we show the link) |
| Generated reports | Auto-expire after 30 days (regenerable) |
| AI usage logs | Kept 24 months (no content) |
| Audit logs | Kept for life of household; deleted with household |
| Share link access logs | 90 days |

Backups: deleted data may persist in Supabase backups up to the backup retention window (7 days on Pro) — disclosed in the privacy policy.

---

## 7. Storage buckets (all **private**)

| Bucket | Path pattern | Max size | Types |
|---|---|---|---|
| `pet-documents` | `household/{hid}/pet/{pid or 'unassigned'}/{docId}/original.{ext}` + `/thumb.jpg` | 20 MB (plan-configurable) | pdf, jpeg, png |
| `pet-photos` | `household/{hid}/pet/{pid}/{uuid}.jpg` | 10 MB | jpeg, png (re-encoded jpeg) |
| `avatars` | `user/{uid}/{uuid}.jpg` | 5 MB | jpeg, png |
| `task-photos` | `household/{hid}/task/{taskId}/{uuid}.jpg` | 10 MB | jpeg, png |
| `reports` | `household/{hid}/reports/{reportId}.pdf` | 100 MB | pdf, csv, zip |
| `support` | `support/{requestId}/{uuid}` | 10 MB | png, jpeg, pdf |

Storage RLS policies parse `household/{hid}/pet/{pid}` from the object path and call `pp_has_pet_perm`. Clients only ever receive signed URLs (≤ 5 minutes).

---

## 8. Migration plan (Phase 1 onward)

`0001_extensions` (pgcrypto, citext, pg_trgm, vector, pgmq, pg_cron, postgis-lite optional) → `0002_enums` → `0003_identity_households` → `0004_rls_helpers` → `0005_pets_contacts` → `0006_storage_policies` → `0007_audit` → `0008_subscriptions_plans` → later phases add their tables with RLS + pgTAP tests **in the same migration PR**. Rule: no table merges without RLS enabled and a test proving cross-household access is denied.
