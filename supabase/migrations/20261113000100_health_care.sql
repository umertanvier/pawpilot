-- PawPilot · Migration 0011 · Phase 4: health records, medications, vaccinations, preventive care,
-- appointments, calendar, reminders and notifications.
-- Plain English:
--   • health_records (+ revisions)  — vet visits, treatments, procedures, lab results, observations…
--   • medications / schedules / logs / refills — doses are stored exactly as written; a "log" (given /
--     skipped) is separate from whether a reminder was answered.
--   • vaccinations — "next due" only from the owner or a confirmed document, never calculated.
--   • preventive_care — flea/tick/heartworm/grooming/dental/checkups on a schedule the owner chooses.
--   • appointments, calendar_events — the shared calendar (recurring events, this/following/all edits).
--   • reminders / reminder_occurrences — one engine behind every reminder; each occurrence is unique.
--   • notifications (+ deliveries), push_tokens, preferences, calendar_feeds (private ICS link).

create type public.pp_health_record_type as enum (
  'vet_visit', 'vaccination', 'medication', 'treatment', 'procedure', 'surgery', 'lab_report',
  'weight', 'allergy', 'observation', 'follow_up', 'other'
);
create type public.pp_med_status as enum ('active', 'completed', 'discontinued');
create type public.pp_admin_status as enum ('given', 'skipped');
create type public.pp_occurrence_status as enum (
  'scheduled', 'notified', 'acknowledged', 'completed', 'skipped', 'unanswered', 'cancelled'
);
create type public.pp_delivery_status as enum (
  'queued', 'sent', 'delivered', 'failed', 'suppressed_quiet_hours', 'suppressed_pref', 'deduplicated'
);
create type public.pp_channel as enum ('push', 'email', 'in_app');
create type public.pp_notification_category as enum (
  'medication', 'appointment', 'vaccination', 'preventive_care', 'caregiver_task', 'missed_task',
  'household_invitation', 'sitter_access', 'document_processing', 'account', 'subscription'
);

-- Like pp_enforce_pet_household, but the pet is optional (household-wide items).
create or replace function public.pp_enforce_optional_pet_household()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.pet_id is not null and not exists (
       select 1 from public.pets where id = new.pet_id and household_id = new.household_id) then
    raise exception 'Pet does not belong to this household' using errcode = '23514';
  end if;
  return new;
end;
$$;

-- Contacts / documents referenced by health items must belong to the same household.
create or replace function public.pp_enforce_household_refs()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_json jsonb := to_jsonb(new);
  v_col text;
  v_id uuid;
begin
  foreach v_col in array tg_argv loop
    v_id := nullif(v_json ->> v_col, '')::uuid;
    if v_id is null then continue; end if;
    if v_col like '%document_id' then
      if not exists (select 1 from public.pet_documents where id = v_id and household_id = new.household_id) then
        raise exception 'Document does not belong to this household' using errcode = '23514';
      end if;
    else
      if not exists (select 1 from public.contacts where id = v_id and household_id = new.household_id) then
        raise exception 'Contact does not belong to this household' using errcode = '23514';
      end if;
    end if;
  end loop;
  return new;
end;
$$;

-- ── Reminders engine ────────────────────────────────────────────────────────
create table public.reminders (
  id                   uuid primary key default gen_random_uuid(),
  household_id         uuid not null references public.households (id) on delete cascade,
  pet_id               uuid references public.pets (id) on delete cascade,
  source_type          text not null check (source_type in ('medication_schedule', 'preventive_care', 'appointment',
                         'calendar_event', 'vaccination_due', 'refill', 'custom')),
  source_id            uuid,
  category             public.pp_notification_category not null,
  title                text not null check (char_length(title) between 1 and 200),
  body                 text check (char_length(body) <= 500),
  rrule                text check (char_length(rrule) <= 200),
  times_of_day         time[] not null default '{}',
  start_date           date not null,
  until_date           date,
  dtstart              timestamptz,             -- exact one-off moment (appointments); overrides dates/times
  timezone             text not null check (char_length(timezone) between 1 and 64),
  follow_household_tz  boolean not null default true,
  lead_minutes         int[] not null default '{0}',
  recipients           uuid[] not null default '{}',   -- user ids; empty = everyone who can see the pet
  exdates              timestamptz[] not null default '{}',
  active               boolean not null default true,
  materialized_until   timestamptz,
  created_by           uuid references public.profiles (id) on delete set null,
  updated_by           uuid references public.profiles (id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  check (dtstart is not null or cardinality(times_of_day) between 1 and 8),
  check (until_date is null or until_date >= start_date),
  check (cardinality(lead_minutes) between 1 and 4)
);
create index reminders_active_idx on public.reminders (active, materialized_until);
create index reminders_source_idx on public.reminders (source_type, source_id);
create index reminders_household_idx on public.reminders (household_id);
create trigger reminders_set_updated_at before update on public.reminders
  for each row execute function public.pp_set_updated_at();
create trigger reminders_stamp_author before insert or update on public.reminders
  for each row execute function public.pp_stamp_author();
create trigger reminders_pet_household before insert or update on public.reminders
  for each row execute function public.pp_enforce_optional_pet_household();
create trigger reminders_no_household_change before update on public.reminders
  for each row execute function public.pp_prevent_household_change();

create table public.reminder_occurrences (
  id               uuid primary key default gen_random_uuid(),
  household_id     uuid not null references public.households (id) on delete cascade,
  reminder_id      uuid not null references public.reminders (id) on delete cascade,
  pet_id           uuid references public.pets (id) on delete cascade,
  scheduled_for    timestamptz not null,
  status           public.pp_occurrence_status not null default 'scheduled',
  snoozed_until    timestamptz,
  snooze_count     int not null default 0,
  notified_at      timestamptz,
  acknowledged_by  uuid references public.profiles (id) on delete set null,
  acknowledged_at  timestamptz,
  completed_by     uuid references public.profiles (id) on delete set null,
  completed_at     timestamptz,
  unanswered_at    timestamptz,
  note             text check (char_length(note) <= 500),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (reminder_id, scheduled_for)       -- never two occurrences for the same moment
);
create index occurrences_due_idx on public.reminder_occurrences (status, scheduled_for)
  where status in ('scheduled', 'notified');
create index occurrences_household_idx on public.reminder_occurrences (household_id, scheduled_for);
create trigger occurrences_set_updated_at before update on public.reminder_occurrences
  for each row execute function public.pp_set_updated_at();

-- ── Health records ──────────────────────────────────────────────────────────
create table public.health_records (
  id                   uuid primary key default gen_random_uuid(),
  household_id         uuid not null references public.households (id) on delete cascade,
  pet_id               uuid not null references public.pets (id) on delete cascade,
  record_type          public.pp_health_record_type not null
                         check (record_type not in ('vaccination', 'medication', 'weight')),
  occurred_on          date not null check (occurred_on <= current_date + 1),
  title                text not null check (char_length(title) between 1 and 200),
  description          text check (char_length(description) <= 4000),
  notes                text check (char_length(notes) <= 4000),
  provider_contact_id  uuid references public.contacts (id) on delete set null,
  provenance           public.pp_provenance not null default 'owner_entered',
  source_document_id   uuid references public.pet_documents (id) on delete set null,
  details              jsonb not null default '{}',
  search_tsv           tsvector generated always as (
                         to_tsvector('english'::regconfig,
                           coalesce(title, '') || ' ' || coalesce(description, '') || ' ' || coalesce(notes, ''))) stored,
  created_by           uuid references public.profiles (id) on delete set null,
  updated_by           uuid references public.profiles (id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create index health_records_pet_idx on public.health_records (pet_id, occurred_on desc);
create index health_records_type_idx on public.health_records (household_id, record_type);
create index health_records_tsv_idx on public.health_records using gin (search_tsv);

create table public.health_record_revisions (
  id                uuid primary key default gen_random_uuid(),
  household_id      uuid not null references public.households (id) on delete cascade,
  health_record_id  uuid not null references public.health_records (id) on delete cascade,
  changed_by        uuid references public.profiles (id) on delete set null,
  changed_at        timestamptz not null default now(),
  changes           jsonb not null
);
create index health_record_revisions_idx on public.health_record_revisions (health_record_id, changed_at desc);

-- Edit history: every change to a health record keeps the old and new value of each field.
create or replace function public.pp_health_record_revision()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb := to_jsonb(old) - array['updated_at', 'updated_by', 'search_tsv', 'created_at', 'created_by'];
  v_new jsonb := to_jsonb(new) - array['updated_at', 'updated_by', 'search_tsv', 'created_at', 'created_by'];
  v_changes jsonb := '{}';
  v_key text;
begin
  for v_key in select jsonb_object_keys(v_new) loop
    if v_old -> v_key is distinct from v_new -> v_key then
      v_changes := v_changes || jsonb_build_object(v_key, jsonb_build_object('from', v_old -> v_key, 'to', v_new -> v_key));
    end if;
  end loop;
  if v_changes <> '{}' then
    insert into public.health_record_revisions (household_id, health_record_id, changed_by, changes)
    values (new.household_id, new.id, (select auth.uid()), v_changes);
  end if;
  return new;
end;
$$;

create trigger health_records_set_updated_at before update on public.health_records
  for each row execute function public.pp_set_updated_at();
create trigger health_records_stamp_author before insert or update on public.health_records
  for each row execute function public.pp_stamp_author();
create trigger health_records_no_household_change before update on public.health_records
  for each row execute function public.pp_prevent_household_change();
create trigger health_records_pet_household before insert or update of pet_id on public.health_records
  for each row execute function public.pp_enforce_pet_household();
create trigger health_records_refs before insert or update on public.health_records
  for each row execute function public.pp_enforce_household_refs('provider_contact_id', 'source_document_id');
create trigger health_records_revision after update on public.health_records
  for each row execute function public.pp_health_record_revision();
create trigger health_records_audit after insert or update or delete on public.health_records
  for each row execute function public.pp_audit_row_change('health_record');

-- ── Medications ─────────────────────────────────────────────────────────────
create table public.medications (
  id                          uuid primary key default gen_random_uuid(),
  household_id                uuid not null references public.households (id) on delete cascade,
  pet_id                      uuid not null references public.pets (id) on delete cascade,
  name                        text not null check (char_length(name) between 1 and 120),
  dosage_text                 text not null check (char_length(dosage_text) between 1 and 300),  -- verbatim
  frequency_text              text not null check (char_length(frequency_text) between 1 and 300), -- verbatim
  start_date                  date,
  end_date                    date check (end_date is null or start_date is null or end_date >= start_date),
  instructions                text check (char_length(instructions) <= 2000),
  prescribing_vet_contact_id  uuid references public.contacts (id) on delete set null,
  prescribing_vet_name        text check (char_length(prescribing_vet_name) <= 120),
  notes                       text check (char_length(notes) <= 2000),
  prescription_document_id    uuid references public.pet_documents (id) on delete set null,
  refill_quantity             text check (char_length(refill_quantity) <= 80),
  refills_remaining           int check (refills_remaining between 0 and 99),
  refill_due_on               date,
  refill_reminder_days_before int check (refill_reminder_days_before between 0 and 60),
  status                      public.pp_med_status not null default 'active',
  discontinued_at             timestamptz,
  discontinued_reason         text check (char_length(discontinued_reason) <= 500),
  provenance                  public.pp_provenance not null default 'owner_entered',
  source_document_id          uuid references public.pet_documents (id) on delete set null,
  created_by                  uuid references public.profiles (id) on delete set null,
  updated_by                  uuid references public.profiles (id) on delete set null,
  created_at                  timestamptz not null default now(),
  updated_at                  timestamptz not null default now()
);
create index medications_pet_idx on public.medications (pet_id, status);
create trigger medications_set_updated_at before update on public.medications
  for each row execute function public.pp_set_updated_at();
create trigger medications_stamp_author before insert or update on public.medications
  for each row execute function public.pp_stamp_author();
create trigger medications_no_household_change before update on public.medications
  for each row execute function public.pp_prevent_household_change();
create trigger medications_pet_household before insert or update of pet_id on public.medications
  for each row execute function public.pp_enforce_pet_household();
create trigger medications_refs before insert or update on public.medications
  for each row execute function public.pp_enforce_household_refs('prescribing_vet_contact_id', 'prescription_document_id', 'source_document_id');
create trigger medications_audit after insert or update or delete on public.medications
  for each row execute function public.pp_audit_row_change('medication');

create table public.medication_schedules (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null references public.households (id) on delete cascade,
  medication_id  uuid not null unique references public.medications (id) on delete cascade,
  pet_id         uuid not null references public.pets (id) on delete cascade,
  reminder_id    uuid not null references public.reminders (id) on delete cascade,
  remind         boolean not null default true,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create trigger medication_schedules_set_updated_at before update on public.medication_schedules
  for each row execute function public.pp_set_updated_at();
create trigger medication_schedules_pet_household before insert or update on public.medication_schedules
  for each row execute function public.pp_enforce_pet_household();

-- What actually happened with a dose — separate from whether anyone answered a reminder.
create table public.medication_logs (
  id              uuid primary key default gen_random_uuid(),
  household_id    uuid not null references public.households (id) on delete cascade,
  pet_id          uuid not null references public.pets (id) on delete cascade,
  medication_id   uuid not null references public.medications (id) on delete cascade,
  occurrence_id   uuid references public.reminder_occurrences (id) on delete set null,
  status          public.pp_admin_status not null,
  administered_at timestamptz not null default now(),
  logged_by       uuid references public.profiles (id) on delete set null default auth.uid(),
  note            text check (char_length(note) <= 500),
  skip_reason     text check (char_length(skip_reason) <= 300),
  created_at      timestamptz not null default now()
);
create unique index medication_logs_one_per_dose on public.medication_logs (occurrence_id) where occurrence_id is not null;
create index medication_logs_med_idx on public.medication_logs (medication_id, administered_at desc);
create trigger medication_logs_pet_household before insert or update on public.medication_logs
  for each row execute function public.pp_enforce_pet_household();
create trigger medication_logs_audit after insert or delete on public.medication_logs
  for each row execute function public.pp_audit_row_change('medication_log');

create table public.refill_events (
  id              uuid primary key default gen_random_uuid(),
  household_id    uuid not null references public.households (id) on delete cascade,
  pet_id          uuid not null references public.pets (id) on delete cascade,
  medication_id   uuid not null references public.medications (id) on delete cascade,
  refilled_on     date not null check (refilled_on <= current_date + 1),
  quantity        text check (char_length(quantity) <= 80),
  notes           text check (char_length(notes) <= 500),
  created_by      uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at      timestamptz not null default now()
);
create index refill_events_med_idx on public.refill_events (medication_id, refilled_on desc);
create trigger refill_events_pet_household before insert or update on public.refill_events
  for each row execute function public.pp_enforce_pet_household();

-- ── Vaccinations & preventive care ──────────────────────────────────────────
create table public.vaccinations (
  id                   uuid primary key default gen_random_uuid(),
  household_id         uuid not null references public.households (id) on delete cascade,
  pet_id               uuid not null references public.pets (id) on delete cascade,
  vaccine_name         text not null check (char_length(vaccine_name) between 1 and 120),
  administered_on      date not null check (administered_on <= current_date + 1),
  next_due_on          date check (next_due_on is null or next_due_on > administered_on),
  -- Only the owner or a confirmed document may set a due date (never computed by PawPilot).
  next_due_provenance  public.pp_provenance check (
                         (next_due_on is null and next_due_provenance is null) or
                         (next_due_on is not null and next_due_provenance is not null
                          and next_due_provenance in ('owner_entered', 'document_confirmed'))),
  clinic_contact_id    uuid references public.contacts (id) on delete set null,
  lot_number           text check (char_length(lot_number) <= 80),
  notes                text check (char_length(notes) <= 2000),
  provenance           public.pp_provenance not null default 'owner_entered',
  source_document_id   uuid references public.pet_documents (id) on delete set null,
  reminder_id          uuid references public.reminders (id) on delete set null,
  created_by           uuid references public.profiles (id) on delete set null,
  updated_by           uuid references public.profiles (id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create index vaccinations_pet_idx on public.vaccinations (pet_id, administered_on desc);
create index vaccinations_due_idx on public.vaccinations (household_id, next_due_on);
create trigger vaccinations_set_updated_at before update on public.vaccinations
  for each row execute function public.pp_set_updated_at();
create trigger vaccinations_stamp_author before insert or update on public.vaccinations
  for each row execute function public.pp_stamp_author();
create trigger vaccinations_no_household_change before update on public.vaccinations
  for each row execute function public.pp_prevent_household_change();
create trigger vaccinations_pet_household before insert or update of pet_id on public.vaccinations
  for each row execute function public.pp_enforce_pet_household();
create trigger vaccinations_refs before insert or update on public.vaccinations
  for each row execute function public.pp_enforce_household_refs('clinic_contact_id', 'source_document_id');
create trigger vaccinations_audit after insert or update or delete on public.vaccinations
  for each row execute function public.pp_audit_row_change('vaccination');

create table public.preventive_care (
  id                      uuid primary key default gen_random_uuid(),
  household_id            uuid not null references public.households (id) on delete cascade,
  pet_id                  uuid not null references public.pets (id) on delete cascade,
  care_type               text not null check (care_type in ('flea', 'tick', 'heartworm', 'grooming', 'dental', 'checkup', 'custom')),
  title                   text not null check (char_length(title) between 1 and 120),
  product_name            text check (char_length(product_name) <= 120),
  rrule                   text check (char_length(rrule) <= 200),
  next_due_on             date,
  local_time              time not null default '09:00',
  last_completed_on       date,
  reminder_id             uuid references public.reminders (id) on delete set null,
  attachment_document_id  uuid references public.pet_documents (id) on delete set null,
  notes                   text check (char_length(notes) <= 2000),
  active                  boolean not null default true,
  created_by              uuid references public.profiles (id) on delete set null,
  updated_by              uuid references public.profiles (id) on delete set null,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);
create index preventive_care_pet_idx on public.preventive_care (pet_id, active);
create trigger preventive_care_set_updated_at before update on public.preventive_care
  for each row execute function public.pp_set_updated_at();
create trigger preventive_care_stamp_author before insert or update on public.preventive_care
  for each row execute function public.pp_stamp_author();
create trigger preventive_care_no_household_change before update on public.preventive_care
  for each row execute function public.pp_prevent_household_change();
create trigger preventive_care_pet_household before insert or update of pet_id on public.preventive_care
  for each row execute function public.pp_enforce_pet_household();
create trigger preventive_care_refs before insert or update on public.preventive_care
  for each row execute function public.pp_enforce_household_refs('attachment_document_id');
create trigger preventive_care_audit after insert or update or delete on public.preventive_care
  for each row execute function public.pp_audit_row_change('preventive_care');

-- ── Appointments & calendar events ──────────────────────────────────────────
create table public.appointments (
  id                   uuid primary key default gen_random_uuid(),
  household_id         uuid not null references public.households (id) on delete cascade,
  pet_id               uuid not null references public.pets (id) on delete cascade,
  kind                 text not null check (kind in ('vet', 'grooming', 'other')),
  title                text not null check (char_length(title) between 1 and 120),
  starts_at            timestamptz not null,
  ends_at              timestamptz check (ends_at is null or ends_at > starts_at),
  timezone             text not null check (char_length(timezone) between 1 and 64),
  provider_contact_id  uuid references public.contacts (id) on delete set null,
  location             text check (char_length(location) <= 300),
  reason               text check (char_length(reason) <= 1000),
  notes                text check (char_length(notes) <= 2000),
  status               text not null default 'scheduled' check (status in ('scheduled', 'completed', 'cancelled', 'missed')),
  reminder_id          uuid references public.reminders (id) on delete set null,
  provenance           public.pp_provenance not null default 'owner_entered',
  source_document_id   uuid references public.pet_documents (id) on delete set null,
  created_by           uuid references public.profiles (id) on delete set null,
  updated_by           uuid references public.profiles (id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create index appointments_household_idx on public.appointments (household_id, starts_at);
create index appointments_pet_idx on public.appointments (pet_id, starts_at);
create trigger appointments_set_updated_at before update on public.appointments
  for each row execute function public.pp_set_updated_at();
create trigger appointments_stamp_author before insert or update on public.appointments
  for each row execute function public.pp_stamp_author();
create trigger appointments_no_household_change before update on public.appointments
  for each row execute function public.pp_prevent_household_change();
create trigger appointments_pet_household before insert or update of pet_id on public.appointments
  for each row execute function public.pp_enforce_pet_household();
create trigger appointments_refs before insert or update on public.appointments
  for each row execute function public.pp_enforce_household_refs('provider_contact_id', 'source_document_id');
create trigger appointments_audit after insert or update or delete on public.appointments
  for each row execute function public.pp_audit_row_change('appointment');

create table public.calendar_events (
  id                uuid primary key default gen_random_uuid(),
  household_id      uuid not null references public.households (id) on delete cascade,
  pet_id            uuid references public.pets (id) on delete cascade,
  event_type        text not null default 'custom' check (event_type in ('custom', 'grooming', 'reminder', 'sitter_assignment')),
  title             text not null check (char_length(title) between 1 and 120),
  description       text check (char_length(description) <= 2000),
  start_date        date not null,
  local_time        time,                       -- null = all day
  duration_minutes  int check (duration_minutes between 5 and 1440),
  timezone          text not null check (char_length(timezone) between 1 and 64),
  rrule             text check (char_length(rrule) <= 200),
  exdates           timestamptz[] not null default '{}',
  parent_event_id   uuid references public.calendar_events (id) on delete cascade,
  recurrence_id     timestamptz,                -- for a one-occurrence change: the original start it replaces
  status            text not null default 'scheduled' check (status in ('scheduled', 'completed', 'cancelled')),
  reminder_id       uuid references public.reminders (id) on delete set null,
  created_by        uuid references public.profiles (id) on delete set null,
  updated_by        uuid references public.profiles (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index calendar_events_household_idx on public.calendar_events (household_id, start_date);
create trigger calendar_events_set_updated_at before update on public.calendar_events
  for each row execute function public.pp_set_updated_at();
create trigger calendar_events_stamp_author before insert or update on public.calendar_events
  for each row execute function public.pp_stamp_author();
create trigger calendar_events_no_household_change before update on public.calendar_events
  for each row execute function public.pp_prevent_household_change();
create trigger calendar_events_pet_household before insert or update of pet_id on public.calendar_events
  for each row execute function public.pp_enforce_optional_pet_household();
create trigger calendar_events_audit after insert or update or delete on public.calendar_events
  for each row execute function public.pp_audit_row_change('calendar_event');

create table public.calendar_feeds (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references public.profiles (id) on delete cascade,
  household_id      uuid not null references public.households (id) on delete cascade,
  token_hash        text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  revoked_at        timestamptz,
  last_accessed_at  timestamptz,
  created_at        timestamptz not null default now()
);
create index calendar_feeds_user_idx on public.calendar_feeds (user_id);

-- ── Notifications ───────────────────────────────────────────────────────────
create table public.notifications (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid references public.households (id) on delete cascade,
  user_id        uuid not null references public.profiles (id) on delete cascade,
  category       public.pp_notification_category not null,
  title          text not null check (char_length(title) between 1 and 200),
  body           text not null check (char_length(body) <= 1000),
  deep_link      text check (char_length(deep_link) <= 300 and deep_link ~ '^/'),
  occurrence_id  uuid references public.reminder_occurrences (id) on delete set null,
  entity_type    text,
  entity_id      uuid,
  read_at        timestamptz,
  archived_at    timestamptz,
  dedupe_key     text not null check (char_length(dedupe_key) <= 300),
  created_at     timestamptz not null default now(),
  unique (user_id, dedupe_key)              -- the same alert is never created twice
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null and archived_at is null;

create table public.push_tokens (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.profiles (id) on delete cascade,
  expo_push_token  text not null unique check (char_length(expo_push_token) <= 250),
  platform         text not null check (platform in ('ios', 'android')),
  device_name      text check (char_length(device_name) <= 120),
  app_version      text check (char_length(app_version) <= 40),
  last_seen_at     timestamptz not null default now(),
  invalidated_at   timestamptz,
  created_at       timestamptz not null default now()
);
create index push_tokens_user_idx on public.push_tokens (user_id) where invalidated_at is null;

create table public.notification_deliveries (
  id                   uuid primary key default gen_random_uuid(),
  notification_id      uuid not null references public.notifications (id) on delete cascade,
  user_id              uuid not null references public.profiles (id) on delete cascade,
  channel              public.pp_channel not null,
  push_token_id        uuid references public.push_tokens (id) on delete cascade,
  status               public.pp_delivery_status not null default 'queued',
  send_after           timestamptz not null default now(),
  attempts             int not null default 0,
  provider_message_id  text,
  error                text check (char_length(error) <= 500),
  attempted_at         timestamptz,
  delivered_at         timestamptz,
  created_at           timestamptz not null default now()
);
create unique index deliveries_unique on public.notification_deliveries
  (notification_id, channel, coalesce(push_token_id, '00000000-0000-0000-0000-000000000000'::uuid));
create index deliveries_queue_idx on public.notification_deliveries (send_after) where status = 'queued';
create index deliveries_receipts_idx on public.notification_deliveries (attempted_at) where status = 'sent' and channel = 'push';

create table public.user_notification_preferences (
  user_id                  uuid primary key references public.profiles (id) on delete cascade,
  channels                 jsonb not null default '{}',
  quiet_hours_start        time,
  quiet_hours_end          time,
  quiet_hours_bypass       public.pp_notification_category[] not null default '{medication}',
  missed_followup_minutes  int not null default 60 check (missed_followup_minutes between 15 and 1440),
  updated_at               timestamptz not null default now(),
  check ((quiet_hours_start is null) = (quiet_hours_end is null))
);
create trigger notification_prefs_set_updated_at before update on public.user_notification_preferences
  for each row execute function public.pp_set_updated_at();

-- When the household moves to another time zone, reminders that follow it move too, and
-- not-yet-handled future occurrences are rebuilt (8:00 AM stays 8:00 AM local).
create or replace function public.pp_household_timezone_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.timezone is distinct from old.timezone then
    update public.reminders
       set timezone = new.timezone, materialized_until = null
     where household_id = new.id and follow_household_tz;
    delete from public.reminder_occurrences o
     using public.reminders r
     where r.id = o.reminder_id and r.household_id = new.id and r.follow_household_tz
       and o.status = 'scheduled' and o.snooze_count = 0
       and (o.notified_at is null or o.scheduled_for > now());
  end if;
  return new;
end;
$$;
create trigger households_timezone_changed after update of timezone on public.households
  for each row execute function public.pp_household_timezone_changed();

-- ── Security ────────────────────────────────────────────────────────────────
alter table public.reminders enable row level security;
alter table public.reminder_occurrences enable row level security;
alter table public.health_records enable row level security;
alter table public.health_record_revisions enable row level security;
alter table public.medications enable row level security;
alter table public.medication_schedules enable row level security;
alter table public.medication_logs enable row level security;
alter table public.refill_events enable row level security;
alter table public.vaccinations enable row level security;
alter table public.preventive_care enable row level security;
alter table public.appointments enable row level security;
alter table public.calendar_events enable row level security;
alter table public.calendar_feeds enable row level security;
alter table public.notifications enable row level security;
alter table public.push_tokens enable row level security;
alter table public.notification_deliveries enable row level security;
alter table public.user_notification_preferences enable row level security;

revoke all on public.reminders, public.reminder_occurrences, public.health_records,
  public.health_record_revisions, public.medications, public.medication_schedules,
  public.medication_logs, public.refill_events, public.vaccinations, public.preventive_care,
  public.appointments, public.calendar_events, public.calendar_feeds, public.notifications,
  public.push_tokens, public.notification_deliveries, public.user_notification_preferences
  from anon, authenticated;

-- Household-wide items (no pet): any member can see; owner/family can change.
create or replace function public.pp_can_household_item(p_household uuid, p_pet uuid, p_perm text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_pet is not null then public.pp_has_pet_perm(p_pet, p_perm)
    when p_perm in ('view', 'view_health', 'complete_tasks') then public.pp_is_household_member(p_household)
    else coalesce(public.pp_household_role(p_household) in ('owner', 'family'), false)
  end;
$$;
revoke all on function public.pp_can_household_item(uuid, uuid, text) from public, anon;
grant execute on function public.pp_can_household_item(uuid, uuid, text) to authenticated, service_role;

-- Reminders: visible with the pet (health categories need health access); changed with edit rights.
grant select, insert, update, delete on public.reminders to authenticated;
create policy "reminders: read"
  on public.reminders for select to authenticated
  using (public.pp_can_household_item(household_id, pet_id,
           case when category in ('medication', 'vaccination', 'preventive_care') then 'view_health' else 'view' end));
create policy "reminders: add"
  on public.reminders for insert to authenticated
  with check (public.pp_can_household_item(household_id, pet_id, 'edit_records'));
create policy "reminders: change"
  on public.reminders for update to authenticated
  using (public.pp_can_household_item(household_id, pet_id, 'edit_records'))
  with check (public.pp_can_household_item(household_id, pet_id, 'edit_records'));
create policy "reminders: delete"
  on public.reminders for delete to authenticated
  using (public.pp_can_household_item(household_id, pet_id, 'edit_records'));

-- Occurrences are written by the server (after it checks permissions); people read them.
grant select on public.reminder_occurrences to authenticated;
create policy "occurrences: read with the reminder"
  on public.reminder_occurrences for select to authenticated
  using (exists (select 1 from public.reminders r where r.id = reminder_id));

-- Health data: read with "view health", change with "edit records".
grant select, insert, delete on public.health_records to authenticated;
grant update (record_type, occurred_on, title, description, notes, provider_contact_id, provenance,
              source_document_id, details, updated_by) on public.health_records to authenticated;
create policy "health records: read" on public.health_records for select to authenticated
  using (public.pp_has_pet_perm(pet_id, 'view_health'));
create policy "health records: add" on public.health_records for insert to authenticated
  with check (public.pp_has_pet_perm(pet_id, 'edit_records'));
create policy "health records: change" on public.health_records for update to authenticated
  using (public.pp_has_pet_perm(pet_id, 'edit_records')) with check (public.pp_has_pet_perm(pet_id, 'edit_records'));
create policy "health records: delete" on public.health_records for delete to authenticated
  using (public.pp_has_pet_perm(pet_id, 'edit_records'));

grant select on public.health_record_revisions to authenticated;
create policy "revisions: read with the record" on public.health_record_revisions for select to authenticated
  using (exists (select 1 from public.health_records h where h.id = health_record_id));

grant select, insert, delete on public.medications to authenticated;
grant update (name, dosage_text, frequency_text, start_date, end_date, instructions, prescribing_vet_contact_id,
              prescribing_vet_name, notes, prescription_document_id, refill_quantity, refills_remaining,
              refill_due_on, refill_reminder_days_before, status, discontinued_at, discontinued_reason, updated_by)
  on public.medications to authenticated;
create policy "medications: read" on public.medications for select to authenticated
  using (public.pp_has_pet_perm(pet_id, 'view_health'));
create policy "medications: add" on public.medications for insert to authenticated
  with check (public.pp_has_pet_perm(pet_id, 'edit_records'));
create policy "medications: change" on public.medications for update to authenticated
  using (public.pp_has_pet_perm(pet_id, 'edit_records')) with check (public.pp_has_pet_perm(pet_id, 'edit_records'));
create policy "medications: delete" on public.medications for delete to authenticated
  using (public.pp_has_pet_perm(pet_id, 'edit_records'));

grant select, insert, delete on public.medication_schedules to authenticated;
grant update (reminder_id, remind) on public.medication_schedules to authenticated;
create policy "schedules: read" on public.medication_schedules for select to authenticated
  using (public.pp_has_pet_perm(pet_id, 'view_health'));
create policy "schedules: write" on public.medication_schedules for all to authenticated
  using (public.pp_has_pet_perm(pet_id, 'edit_records')) with check (public.pp_has_pet_perm(pet_id, 'edit_records'));

-- Anyone who looks after the pet may log a dose (as themselves); fixing mistakes needs edit rights.
grant select, insert, delete on public.medication_logs to authenticated;
create policy "dose logs: read" on public.medication_logs for select to authenticated
  using (public.pp_has_pet_perm(pet_id, 'view_health'));
create policy "dose logs: add as yourself" on public.medication_logs for insert to authenticated
  with check (public.pp_has_pet_perm(pet_id, 'complete_tasks') and public.pp_has_pet_perm(pet_id, 'view_health')
              and logged_by = (select auth.uid()));
create policy "dose logs: remove own or with edit rights" on public.medication_logs for delete to authenticated
  using (logged_by = (select auth.uid()) or public.pp_has_pet_perm(pet_id, 'edit_records'));

grant select, insert, delete on public.refill_events to authenticated;
create policy "refills: read" on public.refill_events for select to authenticated
  using (public.pp_has_pet_perm(pet_id, 'view_health'));
create policy "refills: add" on public.refill_events for insert to authenticated
  with check (public.pp_has_pet_perm(pet_id, 'edit_records'));
create policy "refills: delete" on public.refill_events for delete to authenticated
  using (public.pp_has_pet_perm(pet_id, 'edit_records'));

grant select, insert, delete on public.vaccinations to authenticated;
grant update (vaccine_name, administered_on, next_due_on, next_due_provenance, clinic_contact_id, lot_number,
              notes, source_document_id, provenance, reminder_id, updated_by) on public.vaccinations to authenticated;
create policy "vaccinations: read" on public.vaccinations for select to authenticated
  using (public.pp_has_pet_perm(pet_id, 'view_health'));
create policy "vaccinations: add" on public.vaccinations for insert to authenticated
  with check (public.pp_has_pet_perm(pet_id, 'edit_records'));
create policy "vaccinations: change" on public.vaccinations for update to authenticated
  using (public.pp_has_pet_perm(pet_id, 'edit_records')) with check (public.pp_has_pet_perm(pet_id, 'edit_records'));
create policy "vaccinations: delete" on public.vaccinations for delete to authenticated
  using (public.pp_has_pet_perm(pet_id, 'edit_records'));

grant select, insert, delete on public.preventive_care to authenticated;
grant update (care_type, title, product_name, rrule, next_due_on, local_time, last_completed_on, reminder_id,
              attachment_document_id, notes, active, updated_by) on public.preventive_care to authenticated;
create policy "preventive: read" on public.preventive_care for select to authenticated
  using (public.pp_has_pet_perm(pet_id, 'view_health'));
create policy "preventive: add" on public.preventive_care for insert to authenticated
  with check (public.pp_has_pet_perm(pet_id, 'edit_records'));
create policy "preventive: change" on public.preventive_care for update to authenticated
  using (public.pp_has_pet_perm(pet_id, 'edit_records')) with check (public.pp_has_pet_perm(pet_id, 'edit_records'));
create policy "preventive: delete" on public.preventive_care for delete to authenticated
  using (public.pp_has_pet_perm(pet_id, 'edit_records'));

-- Appointments are part of the shared schedule: anyone who can see the pet sees them.
grant select, insert, delete on public.appointments to authenticated;
grant update (kind, title, starts_at, ends_at, timezone, provider_contact_id, location, reason, notes, status,
              reminder_id, updated_by) on public.appointments to authenticated;
create policy "appointments: read" on public.appointments for select to authenticated
  using (public.pp_has_pet_perm(pet_id, 'view'));
create policy "appointments: add" on public.appointments for insert to authenticated
  with check (public.pp_has_pet_perm(pet_id, 'edit_records'));
create policy "appointments: change" on public.appointments for update to authenticated
  using (public.pp_has_pet_perm(pet_id, 'edit_records')) with check (public.pp_has_pet_perm(pet_id, 'edit_records'));
create policy "appointments: delete" on public.appointments for delete to authenticated
  using (public.pp_has_pet_perm(pet_id, 'edit_records'));

grant select, insert, delete on public.calendar_events to authenticated;
grant update (pet_id, event_type, title, description, start_date, local_time, duration_minutes, timezone, rrule,
              exdates, status, reminder_id, updated_by) on public.calendar_events to authenticated;
create policy "events: read" on public.calendar_events for select to authenticated
  using (public.pp_can_household_item(household_id, pet_id, 'view'));
create policy "events: add" on public.calendar_events for insert to authenticated
  with check (public.pp_can_household_item(household_id, pet_id, 'edit_records'));
create policy "events: change" on public.calendar_events for update to authenticated
  using (public.pp_can_household_item(household_id, pet_id, 'edit_records'))
  with check (public.pp_can_household_item(household_id, pet_id, 'edit_records'));
create policy "events: delete" on public.calendar_events for delete to authenticated
  using (public.pp_can_household_item(household_id, pet_id, 'edit_records'));

-- Private: each person sees only their own feeds, notifications, devices and preferences.
grant select, insert on public.calendar_feeds to authenticated;
grant update (revoked_at) on public.calendar_feeds to authenticated;
create policy "feeds: own" on public.calendar_feeds for select to authenticated using (user_id = (select auth.uid()));
create policy "feeds: create own" on public.calendar_feeds for insert to authenticated
  with check (user_id = (select auth.uid()) and public.pp_is_household_member(household_id));
create policy "feeds: revoke own" on public.calendar_feeds for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select on public.notifications to authenticated;
grant update (read_at, archived_at) on public.notifications to authenticated;
create policy "notifications: own" on public.notifications for select to authenticated using (user_id = (select auth.uid()));
create policy "notifications: mark own" on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select, insert, delete on public.push_tokens to authenticated;
grant update (last_seen_at, device_name, app_version, invalidated_at) on public.push_tokens to authenticated;
create policy "push tokens: own" on public.push_tokens for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select, insert on public.user_notification_preferences to authenticated;
grant update (channels, quiet_hours_start, quiet_hours_end, quiet_hours_bypass, missed_followup_minutes)
  on public.user_notification_preferences to authenticated;
create policy "prefs: own" on public.user_notification_preferences for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
-- notification_deliveries: server only (no grants).

-- When a reminder's schedule changes, future not-yet-handled occurrences are rebuilt from the
-- new definition (handled ones — done, skipped, logged — are kept as history).
create or replace function public.pp_reminder_schedule_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (new.rrule, new.times_of_day, new.start_date, new.until_date, new.dtstart, new.timezone, new.active, new.exdates)
     is distinct from
     (old.rrule, old.times_of_day, old.start_date, old.until_date, old.dtstart, old.timezone, old.active, old.exdates) then
    delete from public.reminder_occurrences
     where reminder_id = new.id and status = 'scheduled' and snooze_count = 0
       and (notified_at is null or scheduled_for > now());   -- untouched moments only
    new.materialized_until := null;
  end if;
  return new;
end;
$$;
create trigger reminders_schedule_changed before update on public.reminders
  for each row execute function public.pp_reminder_schedule_changed();

-- Like pp_has_pet_perm, but for any user (used by the server when deciding who gets a reminder).
create or replace function public.pp_user_has_pet_perm(p_user uuid, p_pet uuid, p_perm text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.pets p
      join public.household_members m on m.household_id = p.household_id and m.user_id = p_user and m.status = 'active'
     where p.id = p_pet
       and (m.role = 'owner' or (
             (m.role <> 'sitter' or exists (
                select 1 from public.sitter_access sa
                 where sa.member_id = m.id and sa.revoked_at is null and now() >= sa.starts_at and now() < sa.expires_at))
             and exists (
                select 1 from public.pet_permissions pp
                 where pp.pet_id = p.id and pp.member_id = m.id
                   and case p_perm
                         when 'view' then pp.can_view
                         when 'view_health' then pp.can_view_health
                         when 'complete_tasks' then pp.can_complete_tasks
                         when 'edit_records' then pp.can_edit_records
                         else false
                       end))));
$$;
revoke all on function public.pp_user_has_pet_perm(uuid, uuid, text) from public, anon, authenticated;
