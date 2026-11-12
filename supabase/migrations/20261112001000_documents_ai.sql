-- PawPilot · Migration 0010 · Phase 3: documents, AI extraction, review, assistant
-- Plain English:
--   • pet_documents       — every uploaded paper (PDF or photo), stored privately.
--   • upload sessions     — lets a big upload pause and resume (weak phone signal).
--   • duplicates          — "this looks like a file you already uploaded" warnings. Never auto-deletes.
--   • extractions         — what the AI read, kept exactly as produced (never edited).
--   • review events       — every confirm / correct / reject a person makes.
--   • confirmed items     — the details a person confirmed; only these become records.
--   • document chunks     — searchable text (+ AI search vectors) for search and the assistant.
--   • jobs                — a simple work queue so slow AI work runs in the background.
--   • ai usage + counters — cost tracking and monthly allowances. Never stores document text.
--   • assistant           — private chat history per person.

create extension if not exists vector with schema extensions;

create type public.pp_document_status as enum (
  'uploaded', 'queued', 'processing', 'review_required', 'confirmed', 'failed', 'archived', 'cancelled'
);
create type public.pp_document_type as enum (
  'vet_invoice', 'vet_estimate', 'vaccination_certificate', 'prescription', 'discharge_summary',
  'lab_report', 'blood_test', 'imaging', 'treatment_plan', 'medication_instructions',
  'preventive_care_record', 'insurance_policy_document', 'insurance_claim_document',
  'visit_summary', 'adoption_record', 'other'
);
create type public.pp_field_review_state as enum ('pending', 'confirmed', 'corrected', 'rejected');

-- Private bucket for in-progress upload pieces (any content type; cleaned up after assembly).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('upload-parts', 'upload-parts', false, 8388608, null)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

-- Audit entries for documents also remember the document's name (so history still makes sense
-- after a document is deleted).
create or replace function public.pp_audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entity text := tg_argv[0];
  v_changed text[];
  v_row jsonb;
  v_household uuid;
  v_pet uuid;
  v_details jsonb := '{}'::jsonb;
begin
  v_row := to_jsonb(coalesce(new, old));
  v_household := (v_row ->> 'household_id')::uuid;
  v_pet := case
             when tg_table_name = 'pets' then (v_row ->> 'id')::uuid
             else nullif(v_row ->> 'pet_id', '')::uuid
           end;

  if tg_op = 'UPDATE' then
    select array_agg(key order by key) into v_changed
    from jsonb_each(to_jsonb(new)) n
    where key not in ('updated_at', 'updated_by')
      and n.value is distinct from (to_jsonb(old) -> key);
    if v_changed is null then
      return new;
    end if;
    v_details := jsonb_build_object('changed_fields', to_jsonb(v_changed));
  end if;

  if tg_table_name = 'pets' then
    v_details := v_details || jsonb_build_object('pet_name', v_row ->> 'name');
  end if;
  -- Keep a document's name in its history even after the document is deleted.
  if tg_table_name = 'pet_documents' then
    v_details := v_details || jsonb_build_object('title', v_row ->> 'title');
  end if;

  -- When a whole household is being deleted, its audit rows go too; skip logging.
  if tg_op = 'DELETE' and not exists (select 1 from public.households where id = v_household) then
    return old;
  end if;
  -- Child rows removed because their pet was deleted are covered by the pet's own entry.
  if tg_op = 'DELETE' and tg_table_name <> 'pets' and v_pet is not null
     and not exists (select 1 from public.pets where id = v_pet) then
    return old;
  end if;

  perform public.pp_audit(
    v_household,
    v_entity || '.' || case tg_op when 'INSERT' then 'created' when 'UPDATE' then 'updated' else 'deleted' end,
    v_entity,
    (v_row ->> 'id')::uuid,
    case when tg_op = 'DELETE' and tg_table_name = 'pets' then null else v_pet end,
    v_details
  );
  return coalesce(new, old);
end;
$$;

-- ── Documents ───────────────────────────────────────────────────────────────
create table public.pet_documents (
  id                  uuid primary key default gen_random_uuid(),
  household_id        uuid not null references public.households (id) on delete cascade,
  pet_id              uuid not null references public.pets (id) on delete cascade,
  title               text not null check (char_length(btrim(title)) between 1 and 200),
  original_filename   text not null check (char_length(original_filename) between 1 and 255),
  mime_type           text not null check (mime_type in ('application/pdf', 'image/jpeg', 'image/png')),
  size_bytes          bigint not null check (size_bytes > 0),
  page_count          int check (page_count > 0),
  storage_path        text not null unique check (char_length(storage_path) <= 400),
  thumbnail_path      text check (char_length(thumbnail_path) <= 400),
  sha256              text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  perceptual_hash     text check (perceptual_hash ~ '^[0-9a-f]{16}$'),
  text_fingerprint    text check (text_fingerprint ~ '^[0-9a-f]{64}$'),
  has_text_layer      boolean,
  document_type       public.pp_document_type,
  type_confirmed      boolean not null default false,
  document_date       date,
  clinic_contact_id   uuid references public.contacts (id) on delete set null,
  status              public.pp_document_status not null default 'uploaded',
  status_reason       text check (char_length(status_reason) <= 500),
  processing_attempts int not null default 0,
  cancel_requested    boolean not null default false,
  category_tags       text[] not null default '{}' check (cardinality(category_tags) <= 20),
  archived_at         timestamptz,
  source              text not null default 'upload' check (source in ('upload', 'camera_scan', 'email_forward')),
  search_tsv          tsvector,
  created_by          uuid references public.profiles (id) on delete set null,
  updated_by          uuid references public.profiles (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index pet_documents_household_idx on public.pet_documents (household_id, created_at desc);
create index pet_documents_pet_idx on public.pet_documents (pet_id, document_date desc nulls last);
create index pet_documents_sha_idx on public.pet_documents (household_id, sha256);
create index pet_documents_active_idx on public.pet_documents (status) where status in ('queued', 'processing');
create index pet_documents_tsv_idx on public.pet_documents using gin (search_tsv);
create index pet_documents_title_trgm_idx on public.pet_documents using gin (title extensions.gin_trgm_ops);

create or replace function public.pp_document_tsv()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.search_tsv :=
    setweight(to_tsvector('english'::regconfig, coalesce(new.title, '')), 'A') ||
    setweight(to_tsvector('english'::regconfig, coalesce(new.original_filename, '')), 'B') ||
    setweight(to_tsvector('english'::regconfig, array_to_string(new.category_tags, ' ')), 'B') ||
    setweight(to_tsvector('english'::regconfig, replace(coalesce(new.document_type::text, ''), '_', ' ')), 'C');
  return new;
end;
$$;
create trigger pet_documents_tsv before insert or update of title, original_filename, category_tags, document_type
  on public.pet_documents for each row execute function public.pp_document_tsv();
create trigger pet_documents_set_updated_at before update on public.pet_documents
  for each row execute function public.pp_set_updated_at();
create trigger pet_documents_stamp_author before insert or update on public.pet_documents
  for each row execute function public.pp_stamp_author();
create trigger pet_documents_no_household_change before update on public.pet_documents
  for each row execute function public.pp_prevent_household_change();
create trigger pet_documents_pet_household before insert or update of pet_id on public.pet_documents
  for each row execute function public.pp_enforce_pet_household();
-- Audit meaningful changes only (not every background status tick).
create trigger pet_documents_audit_ins_del after insert or delete on public.pet_documents
  for each row execute function public.pp_audit_row_change('document');
create trigger pet_documents_audit_upd after update of title, pet_id, category_tags, archived_at, document_type, document_date, clinic_contact_id
  on public.pet_documents for each row execute function public.pp_audit_row_change('document');

-- A document's clinic must be one of the household's contacts.
create or replace function public.pp_enforce_document_contact()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.clinic_contact_id is not null and not exists (
       select 1 from public.contacts where id = new.clinic_contact_id and household_id = new.household_id) then
    raise exception 'Contact does not belong to this household' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger pet_documents_contact before insert or update of clinic_contact_id on public.pet_documents
  for each row execute function public.pp_enforce_document_contact();

-- People may only move a document's status along the paths the app offers.
-- (Background processing runs as the server's own role and is not limited by this.)
create or replace function public.pp_document_status_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user <> 'authenticated' or new.status = old.status then
    return new;
  end if;
  if (old.status in ('uploaded', 'failed', 'cancelled') and new.status = 'queued')           -- read / retry
     or (old.status in ('queued') and new.status = 'cancelled')                              -- cancel before start
     or (old.status = 'review_required' and new.status = 'confirmed')                        -- confirm
     or (old.status = 'confirmed' and new.status = 'review_required') then                   -- reopen
    return new;
  end if;
  raise exception 'That status change is not allowed' using errcode = '23514';
end;
$$;
create trigger pet_documents_status_guard before update of status on public.pet_documents
  for each row execute function public.pp_document_status_guard();

-- ── Resumable uploads ───────────────────────────────────────────────────────
create table public.document_upload_sessions (
  id              uuid primary key default gen_random_uuid(),
  household_id    uuid not null references public.households (id) on delete cascade,
  pet_id          uuid not null references public.pets (id) on delete cascade,
  user_id         uuid not null references public.profiles (id) on delete cascade,
  mode            text not null default 'file' check (mode in ('file', 'scan')),
  filename        text not null check (char_length(filename) between 1 and 255),
  declared_type   text not null check (char_length(declared_type) <= 100),
  size_bytes      bigint not null check (size_bytes > 0 and size_bytes <= 104857600),
  chunk_size      int not null check (chunk_size between 262144 and 8388608),
  total_chunks    int not null check (total_chunks between 1 and 400),
  received        int[] not null default '{}',
  status          text not null default 'open' check (status in ('open', 'completed', 'failed', 'expired')),
  document_id     uuid references public.pet_documents (id) on delete set null,
  expires_at      timestamptz not null default now() + interval '24 hours',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index upload_sessions_user_idx on public.document_upload_sessions (user_id, created_at desc);
create trigger upload_sessions_set_updated_at before update on public.document_upload_sessions
  for each row execute function public.pp_set_updated_at();
create trigger upload_sessions_pet_household before insert or update on public.document_upload_sessions
  for each row execute function public.pp_enforce_pet_household();

-- ── Duplicates ──────────────────────────────────────────────────────────────
create table public.document_duplicates (
  id                   uuid primary key default gen_random_uuid(),
  household_id         uuid not null references public.households (id) on delete cascade,
  document_id          uuid not null references public.pet_documents (id) on delete cascade,
  matches_document_id  uuid not null references public.pet_documents (id) on delete cascade,
  match_kind           text not null check (match_kind in ('exact_hash', 'perceptual', 'text_similar', 'metadata')),
  similarity           numeric(4, 3) not null check (similarity between 0 and 1),
  resolution           text check (resolution in ('kept_both', 'removed_new', 'removed_existing', 'dismissed')),
  resolved_by          uuid references public.profiles (id) on delete set null,
  resolved_at          timestamptz,
  created_at           timestamptz not null default now(),
  unique (document_id, matches_document_id),
  check (document_id <> matches_document_id)
);
create index document_duplicates_doc_idx on public.document_duplicates (document_id) where resolution is null;

-- ── AI extraction (immutable versions) ──────────────────────────────────────
create table public.document_extractions (
  id                   uuid primary key default gen_random_uuid(),
  household_id         uuid not null references public.households (id) on delete cascade,
  document_id          uuid not null references public.pet_documents (id) on delete cascade,
  version              int not null check (version > 0),
  status               text not null check (status in ('succeeded', 'partial', 'failed')),
  model_classify       text not null,
  model_extract        text not null,
  prompt_version       text not null,
  schema_version       text not null,
  classified_type      public.pp_document_type,
  type_confidence      numeric(4, 3),
  pet_match            jsonb,
  summary              text check (char_length(summary) <= 2000),
  fields               jsonb not null default '{}',
  line_items           jsonb not null default '[]',
  medications          jsonb not null default '[]',
  vaccinations         jsonb not null default '[]',
  treatments           jsonb not null default '[]',
  follow_ups           jsonb not null default '[]',
  extra_lists          jsonb not null default '{}',   -- fees, lab results, conditions as written
  validation_issues    jsonb not null default '[]',
  injection_suspected  boolean not null default false,
  error_code           text,
  error_message        text check (char_length(error_message) <= 500),
  input_tokens         int,
  output_tokens        int,
  cost_estimate_usd    numeric(10, 6),
  created_at           timestamptz not null default now(),
  unique (document_id, version)
);
create index document_extractions_doc_idx on public.document_extractions (document_id, version desc);

create table public.extraction_review_events (
  id              uuid primary key default gen_random_uuid(),
  household_id    uuid not null references public.households (id) on delete cascade,
  document_id     uuid not null references public.pet_documents (id) on delete cascade,
  extraction_id   uuid not null references public.document_extractions (id) on delete cascade,
  field_path      text not null check (char_length(field_path) <= 200),
  action          public.pp_field_review_state not null,
  previous_value  jsonb,
  new_value       jsonb,
  reviewer_id     uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now()
);
create index review_events_doc_idx on public.extraction_review_events (document_id, created_at);

-- What a person confirmed. Items whose destination exists today (weight, clinic contact) are
-- applied immediately; the rest wait here until their feature ships (medications, vaccines,
-- expenses…) and are then offered for import. Nothing confirmed is ever dropped.
create table public.confirmed_items (
  id              uuid primary key default gen_random_uuid(),
  household_id    uuid not null references public.households (id) on delete cascade,
  pet_id          uuid not null references public.pets (id) on delete cascade,
  document_id     uuid references public.pet_documents (id) on delete set null,
  extraction_id   uuid references public.document_extractions (id) on delete set null,
  kind            text not null check (kind in (
                    'document_facts', 'medication', 'vaccination', 'treatment', 'line_item',
                    'invoice_totals', 'follow_up', 'weight', 'clinic', 'insurance', 'lab_result', 'condition')),
  data            jsonb not null,
  status          text not null check (status in ('applied', 'awaiting_feature', 'dismissed')),
  applied_table   text,
  applied_id      uuid,
  created_by      uuid references public.profiles (id) on delete set null,
  updated_by      uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index confirmed_items_pet_idx on public.confirmed_items (pet_id, kind, status);
create index confirmed_items_doc_idx on public.confirmed_items (document_id);
create trigger confirmed_items_set_updated_at before update on public.confirmed_items
  for each row execute function public.pp_set_updated_at();
create trigger confirmed_items_stamp_author before insert or update on public.confirmed_items
  for each row execute function public.pp_stamp_author();
create trigger confirmed_items_pet_household before insert or update on public.confirmed_items
  for each row execute function public.pp_enforce_pet_household();
create trigger confirmed_items_audit after insert or delete on public.confirmed_items
  for each row execute function public.pp_audit_row_change('confirmed_item');

-- Weights confirmed from a document keep a link to it.
alter table public.weight_measurements
  add constraint weight_measurements_source_document_fk
  foreign key (source_document_id) references public.pet_documents (id) on delete set null;

-- ── Searchable text + AI search vectors ─────────────────────────────────────
create table public.document_chunks (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households (id) on delete cascade,
  document_id   uuid not null references public.pet_documents (id) on delete cascade,
  pet_id        uuid not null references public.pets (id) on delete cascade,
  chunk_index   int not null check (chunk_index >= 0),
  page          int check (page > 0),
  content       text not null check (char_length(content) between 1 and 8000),
  embedding     extensions.vector(1536),
  search_tsv    tsvector generated always as (to_tsvector('english'::regconfig, content)) stored,
  created_at    timestamptz not null default now(),
  unique (document_id, chunk_index)
);
create index document_chunks_tsv_idx on public.document_chunks using gin (search_tsv);
create index document_chunks_doc_idx on public.document_chunks (document_id);
create index document_chunks_embedding_idx on public.document_chunks
  using hnsw (embedding extensions.vector_cosine_ops);

-- ── Background work queue ───────────────────────────────────────────────────
create table public.jobs (
  id            bigint generated always as identity primary key,
  kind          text not null check (kind in ('process_document', 'embed_document', 'cleanup_upload', 'delete_files')),
  household_id  uuid references public.households (id) on delete cascade,
  payload       jsonb not null default '{}',
  dedupe_key    text,
  status        text not null default 'queued' check (status in ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
  attempts      int not null default 0,
  max_attempts  int not null default 3 check (max_attempts between 1 and 10),
  run_after     timestamptz not null default now(),
  locked_at     timestamptz,
  locked_by     text,
  last_error    text check (char_length(last_error) <= 1000),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index jobs_ready_idx on public.jobs (run_after, id) where status = 'queued';
create unique index jobs_dedupe_idx on public.jobs (kind, dedupe_key)
  where dedupe_key is not null and status in ('queued', 'running');
create trigger jobs_set_updated_at before update on public.jobs
  for each row execute function public.pp_set_updated_at();

-- Claim up to p_max ready jobs. Jobs stuck "running" for 10+ minutes (crashed worker) are retried.
create or replace function public.pp_claim_jobs(p_worker text, p_max int default 5)
returns setof public.jobs
language sql
set search_path = ''
as $$
  update public.jobs j
     set status = 'running', locked_at = now(), locked_by = p_worker, attempts = j.attempts + 1
   where j.id in (
     select id from public.jobs
      where (status = 'queued' and run_after <= now())
         or (status = 'running' and locked_at < now() - interval '10 minutes')
      order by run_after, id
      for update skip locked
      limit greatest(1, least(p_max, 50)))
  returning j.*;
$$;

-- ── AI usage (no prompts or document text — only counts and costs) ──────────
create table public.ai_usage_logs (
  id                 bigint generated always as identity primary key,
  household_id       uuid references public.households (id) on delete cascade,
  user_id            uuid references public.profiles (id) on delete set null,
  feature            text not null check (feature in ('classify', 'extract', 'assistant', 'bill_explain', 'compare', 'questions', 'nl_search', 'embedding')),
  model              text not null,
  input_tokens       int not null default 0,
  output_tokens      int not null default 0,
  cached_tokens      int not null default 0,
  cost_estimate_usd  numeric(10, 6) not null default 0,
  latency_ms         int,
  status             text not null check (status in ('ok', 'error', 'refused', 'blocked_budget', 'blocked_quota')),
  document_id        uuid references public.pet_documents (id) on delete set null,
  created_at         timestamptz not null default now()
);
create index ai_usage_household_idx on public.ai_usage_logs (household_id, created_at desc);
create index ai_usage_created_idx on public.ai_usage_logs (created_at);

create table public.usage_counters (
  household_id  uuid not null references public.households (id) on delete cascade,
  period_month  date not null check (extract(day from period_month) = 1),
  metric        text not null check (metric in ('ai_extractions', 'ai_messages')),
  used          int not null default 0 check (used >= 0),
  primary key (household_id, period_month, metric)
);

-- Atomically use one unit of a monthly allowance. Returns false when the limit is reached.
create or replace function public.pp_consume_quota(p_household uuid, p_metric text, p_limit int)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', now() at time zone 'utc')::date;
  v_used int;
begin
  insert into public.usage_counters (household_id, period_month, metric, used)
  values (p_household, v_month, p_metric, 0)
  on conflict do nothing;
  update public.usage_counters
     set used = used + 1
   where household_id = p_household and period_month = v_month and metric = p_metric and used < p_limit
  returning used into v_used;
  return v_used is not null;
end;
$$;

-- Give back a unit when the work could not be done (e.g. the AI service failed).
create or replace function public.pp_refund_quota(p_household uuid, p_metric text)
returns void
language sql
set search_path = ''
as $$
  update public.usage_counters
     set used = greatest(used - 1, 0)
   where household_id = p_household and metric = p_metric
     and period_month = date_trunc('month', now() at time zone 'utc')::date;
$$;

-- ── Assistant conversations (private to each person) ────────────────────────
create table public.assistant_conversations (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households (id) on delete cascade,
  user_id       uuid not null references public.profiles (id) on delete cascade,
  pet_id        uuid references public.pets (id) on delete set null,
  title         text not null default 'New conversation' check (char_length(title) <= 120),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index assistant_conversations_user_idx on public.assistant_conversations (user_id, updated_at desc);
create trigger assistant_conversations_set_updated_at before update on public.assistant_conversations
  for each row execute function public.pp_set_updated_at();

create table public.assistant_messages (
  id               uuid primary key default gen_random_uuid(),
  conversation_id  uuid not null references public.assistant_conversations (id) on delete cascade,
  role             text not null check (role in ('user', 'assistant')),
  content          text not null check (char_length(content) <= 20000),
  citations        jsonb not null default '[]',
  safety           jsonb not null default '{}',
  status           text not null default 'complete' check (status in ('complete', 'error', 'stopped')),
  created_at       timestamptz not null default now()
);
create index assistant_messages_conv_idx on public.assistant_messages (conversation_id, created_at);

-- ── Security ────────────────────────────────────────────────────────────────
alter table public.pet_documents enable row level security;
alter table public.document_upload_sessions enable row level security;
alter table public.document_duplicates enable row level security;
alter table public.document_extractions enable row level security;
alter table public.extraction_review_events enable row level security;
alter table public.confirmed_items enable row level security;
alter table public.document_chunks enable row level security;
alter table public.jobs enable row level security;
alter table public.ai_usage_logs enable row level security;
alter table public.usage_counters enable row level security;
alter table public.assistant_conversations enable row level security;
alter table public.assistant_messages enable row level security;

revoke all on public.pet_documents, public.document_upload_sessions, public.document_duplicates,
  public.document_extractions, public.extraction_review_events, public.confirmed_items,
  public.document_chunks, public.jobs, public.ai_usage_logs, public.usage_counters,
  public.assistant_conversations, public.assistant_messages from anon, authenticated;
revoke all on function public.pp_claim_jobs(text, int) from public, anon, authenticated;
revoke all on function public.pp_consume_quota(uuid, text, int) from public, anon, authenticated;
revoke all on function public.pp_refund_quota(uuid, text) from public, anon, authenticated;

-- Documents: read with "view documents"; add / change / delete with "manage documents".
grant select, insert, delete on public.pet_documents to authenticated;
grant update (pet_id, title, document_type, type_confirmed, document_date, clinic_contact_id, status,
              status_reason, cancel_requested, category_tags, archived_at, updated_by)
  on public.pet_documents to authenticated;
create policy "documents: read with view permission"
  on public.pet_documents for select to authenticated
  using (public.pp_has_pet_perm(pet_id, 'view_documents'));
create policy "documents: add with manage permission"
  on public.pet_documents for insert to authenticated
  with check (public.pp_has_pet_perm(pet_id, 'manage_documents'));
create policy "documents: change with manage permission"
  on public.pet_documents for update to authenticated
  using (public.pp_has_pet_perm(pet_id, 'manage_documents'))
  with check (public.pp_has_pet_perm(pet_id, 'manage_documents'));
create policy "documents: delete with manage permission"
  on public.pet_documents for delete to authenticated
  using (public.pp_has_pet_perm(pet_id, 'manage_documents'));

-- Upload sessions: only the person uploading, and only for pets they can add documents to.
grant select, insert on public.document_upload_sessions to authenticated;
grant update (received, status, document_id) on public.document_upload_sessions to authenticated;
create policy "uploads: own sessions"
  on public.document_upload_sessions for select to authenticated
  using (user_id = (select auth.uid()));
create policy "uploads: start for pets I manage"
  on public.document_upload_sessions for insert to authenticated
  with check (user_id = (select auth.uid()) and public.pp_has_pet_perm(pet_id, 'manage_documents'));
create policy "uploads: update own"
  on public.document_upload_sessions for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and public.pp_has_pet_perm(pet_id, 'manage_documents'));

-- Helper: can the caller view / manage this document?
create or replace function public.pp_doc_perm(p_document uuid, p_perm text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.pet_documents d
     where d.id = p_document and public.pp_has_pet_perm(d.pet_id, p_perm));
$$;
revoke all on function public.pp_doc_perm(uuid, text) from public, anon;
grant execute on function public.pp_doc_perm(uuid, text) to authenticated;

grant select, insert on public.document_duplicates to authenticated;
grant update (resolution, resolved_by, resolved_at) on public.document_duplicates to authenticated;
create policy "duplicates: read when both documents are visible"
  on public.document_duplicates for select to authenticated
  using (public.pp_doc_perm(document_id, 'view_documents') and public.pp_doc_perm(matches_document_id, 'view_documents'));
create policy "duplicates: record for documents I manage"
  on public.document_duplicates for insert to authenticated
  with check (public.pp_doc_perm(document_id, 'manage_documents') and public.pp_doc_perm(matches_document_id, 'view_documents'));
create policy "duplicates: resolve for documents I manage"
  on public.document_duplicates for update to authenticated
  using (public.pp_doc_perm(document_id, 'manage_documents'))
  with check (public.pp_doc_perm(document_id, 'manage_documents') and resolved_by = (select auth.uid()));

-- Extractions are written only by the server's background worker; people can read them.
grant select on public.document_extractions to authenticated;
create policy "extractions: read with view permission"
  on public.document_extractions for select to authenticated
  using (public.pp_doc_perm(document_id, 'view_documents'));

grant select, insert on public.extraction_review_events to authenticated;
create policy "review events: read with view permission"
  on public.extraction_review_events for select to authenticated
  using (public.pp_doc_perm(document_id, 'view_documents'));
create policy "review events: write with manage permission, as yourself"
  on public.extraction_review_events for insert to authenticated
  with check (public.pp_doc_perm(document_id, 'manage_documents') and reviewer_id = (select auth.uid()));

grant select, insert on public.confirmed_items to authenticated;
grant update (status, applied_table, applied_id, updated_by) on public.confirmed_items to authenticated;
create policy "confirmed items: read with document view permission"
  on public.confirmed_items for select to authenticated
  using (public.pp_has_pet_perm(pet_id, 'view_documents'));
create policy "confirmed items: add with document manage permission"
  on public.confirmed_items for insert to authenticated
  with check (public.pp_has_pet_perm(pet_id, 'manage_documents'));
create policy "confirmed items: update with document manage permission"
  on public.confirmed_items for update to authenticated
  using (public.pp_has_pet_perm(pet_id, 'manage_documents'))
  with check (public.pp_has_pet_perm(pet_id, 'manage_documents'));

grant select on public.document_chunks to authenticated;
create policy "chunks: read with view permission"
  on public.document_chunks for select to authenticated
  using (public.pp_has_pet_perm(pet_id, 'view_documents'));

-- Jobs: no client access at all. Usage: household owners can see their own household's totals.
grant select on public.ai_usage_logs, public.usage_counters to authenticated;
create policy "ai usage: household owner reads"
  on public.ai_usage_logs for select to authenticated
  using (public.pp_is_household_owner(household_id));
create policy "usage counters: household members read"
  on public.usage_counters for select to authenticated
  using (public.pp_is_household_member(household_id));

grant select, insert, delete on public.assistant_conversations to authenticated;
grant update (title, pet_id, updated_at) on public.assistant_conversations to authenticated;
create policy "conversations: only my own"
  on public.assistant_conversations for select to authenticated
  using (user_id = (select auth.uid()) and public.pp_is_household_member(household_id));
create policy "conversations: start my own"
  on public.assistant_conversations for insert to authenticated
  with check (user_id = (select auth.uid()) and public.pp_is_household_member(household_id)
              and (pet_id is null or public.pp_has_pet_perm(pet_id, 'view')));
create policy "conversations: rename my own"
  on public.assistant_conversations for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and (pet_id is null or public.pp_has_pet_perm(pet_id, 'view')));
create policy "conversations: delete my own"
  on public.assistant_conversations for delete to authenticated
  using (user_id = (select auth.uid()));

grant select, insert on public.assistant_messages to authenticated;
create policy "messages: in my conversations"
  on public.assistant_messages for select to authenticated
  using (exists (select 1 from public.assistant_conversations c
                  where c.id = conversation_id and c.user_id = (select auth.uid())));
create policy "messages: add to my conversations"
  on public.assistant_messages for insert to authenticated
  with check (exists (select 1 from public.assistant_conversations c
                       where c.id = conversation_id and c.user_id = (select auth.uid())));

-- Hybrid document search for the assistant and Smart Search. Runs with the caller's
-- permissions (security invoker), so it can only ever return chunks the caller may read.
create or replace function public.pp_search_chunks(
  p_query_text text,
  p_query_embedding extensions.vector(1536) default null,
  p_pet uuid default null,
  p_limit int default 8
)
returns table (chunk_id uuid, document_id uuid, pet_id uuid, page int, content text, score real)
language sql
stable
security invoker
set search_path = ''
as $$
  -- Any of the question's words may match (ranked by how many and how close).
  with q as (select nullif(replace(plainto_tsquery('english'::regconfig, coalesce(p_query_text, ''))::text, ' & ', ' | '), '')::tsquery as tsq),
  kw as (
    select c.id, ts_rank_cd(c.search_tsv, q.tsq) as r
      from public.document_chunks c, q
     where q.tsq is not null and c.search_tsv operator(pg_catalog.@@) q.tsq
       and (p_pet is null or c.pet_id = p_pet)
     order by r desc limit 40),
  vec as (
    select c.id, 1 - (c.embedding operator(extensions.<=>) p_query_embedding) as r
      from public.document_chunks c
     where p_query_embedding is not null and c.embedding is not null
       and (p_pet is null or c.pet_id = p_pet)
     order by c.embedding operator(extensions.<=>) p_query_embedding limit 40),
  scored as (
    select id, sum(s)::real as score from (
      select id, 1.0 / (60 + row_number() over (order by r desc)) as s from kw
      union all
      select id, 1.0 / (60 + row_number() over (order by r desc)) as s from vec) u
    group by id)
  select c.id, c.document_id, c.pet_id, c.page, c.content, s.score
    from scored s join public.document_chunks c on c.id = s.id
   order by s.score desc
   limit greatest(1, least(p_limit, 20));
$$;
revoke all on function public.pp_search_chunks(text, extensions.vector, uuid, int) from public, anon;
grant execute on function public.pp_search_chunks(text, extensions.vector, uuid, int) to authenticated;

-- Onboarding: mark "upload existing records" done automatically on the first upload.
create or replace function public.pp_onboarding_document_added()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.created_by is not null then
    update public.profiles
       set onboarding_state = onboarding_state || '{"upload_records":"done"}'::jsonb
     where id = new.created_by and not (onboarding_state ? 'upload_records');
  end if;
  return new;
end;
$$;
create trigger pet_documents_onboarding after insert on public.pet_documents
  for each row execute function public.pp_onboarding_document_added();
