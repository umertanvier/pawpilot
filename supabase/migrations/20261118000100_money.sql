-- Phase 6 — Pet Wallet (expenses, insurance, claims), cost forecast, Vet Bill Rescue
-- (estimates, explanations, comparisons, questions, assistance directory, applications,
-- out-of-pocket planning).
--
-- Permission model (per pet, Phase 1 flags): reading money needs "view expenses", changing it
-- needs "manage expenses"; insurance additionally needs "view insurance". Items not tied to a pet
-- (shared expenses, applications for the household) are for the owner, and for family members who
-- hold the same permission on at least one pet.
--
-- Plans (configuration in plan_definitions): expenses + forecast and Vet Bill Rescue need Plus;
-- insurance + claims need Family; the Assistance Finder and application organizer are on every plan.

-- ── Helpers ─────────────────────────────────────────────────────────────────
create or replace function public.pp_can_money(p_household uuid, p_pet uuid, p_perm text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_perm not in ('view_expenses', 'manage_expenses', 'view_insurance') then false
    when p_pet is not null then public.pp_has_pet_perm(p_pet, p_perm)
    when public.pp_household_role(p_household) = 'owner' then true
    when public.pp_household_role(p_household) = 'family' then exists (
      select 1 from public.pets p
       where p.household_id = p_household
         and public.pp_has_pet_perm(p.id, p_perm))
    else false
  end;
$$;
revoke all on function public.pp_can_money(uuid, uuid, text) from public, anon;
grant execute on function public.pp_can_money(uuid, uuid, text) to authenticated, service_role;

-- Plan gate with a full, plain sentence (the Phase 5 helper always says "Family plan").
create or replace function public.pp_require_feature(p_household uuid, p_feature text, p_message text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.pp_plan_feature(p_household, p_feature) then
    raise exception 'PLAN_LIMIT:%', p_feature using errcode = 'P0001', hint = p_message;
  end if;
end;
$$;
revoke all on function public.pp_require_feature(uuid, text, text) from public, anon;
grant execute on function public.pp_require_feature(uuid, text, text) to authenticated, service_role;

-- Trigger form: tg_argv = (feature, message). Checked on insert only, so a downgrade never
-- blocks reading or tidying up existing data.
create or replace function public.pp_gate_feature()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.pp_require_feature(new.household_id, tg_argv[0], tg_argv[1]);
  return new;
end;
$$;

-- A linked document must be one of this household's (and, when the row has a pet, that pet's).
create or replace function public.pp_enforce_document_link()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc uuid := (to_jsonb(new) ->> tg_argv[0])::uuid;
  v_pet uuid := nullif(to_jsonb(new) ->> 'pet_id', '')::uuid;
begin
  if v_doc is null then return new; end if;
  if not exists (select 1 from public.pet_documents d
                  where d.id = v_doc and d.household_id = new.household_id
                    and (v_pet is null or d.pet_id = v_pet)) then
    raise exception 'That document belongs to another pet or household' using errcode = '23514';
  end if;
  return new;
end;
$$;

-- ── Reminders: two more sources ──────────────────────────────────────────────
alter table public.reminders drop constraint reminders_source_type_check;
alter table public.reminders add constraint reminders_source_type_check
  check (source_type in ('medication_schedule', 'preventive_care', 'appointment', 'calendar_event',
                         'vaccination_due', 'refill', 'custom', 'care_task',
                         'insurance_renewal', 'assistance_followup'));

-- Money reminders are only visible with "view expenses".
drop policy "reminders: read" on public.reminders;
create policy "reminders: read"
  on public.reminders for select to authenticated
  using (case when category = 'money'
              then public.pp_can_money(household_id, pet_id, 'view_expenses')
              else public.pp_can_household_item(household_id, pet_id,
                     case when category in ('medication', 'vaccination', 'preventive_care') then 'view_health' else 'view' end)
         end);

-- ── Expense categories ───────────────────────────────────────────────────────
create table public.expense_categories (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid references public.households (id) on delete cascade,   -- null = built in
  name          text not null check (char_length(btrim(name)) between 1 and 60),
  slug          text not null check (slug ~ '^[a-z0-9_]{1,60}$'),
  icon          text not null default 'tag' check (char_length(icon) <= 40),
  is_system     boolean not null default false,
  sort_order    int not null default 100,
  archived_at   timestamptz,
  created_by    uuid references public.profiles (id) on delete set null,
  updated_by    uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (is_system = (household_id is null))
);
create unique index expense_categories_system_slug on public.expense_categories (slug) where household_id is null;
create unique index expense_categories_household_slug on public.expense_categories (household_id, slug) where household_id is not null;
create trigger expense_categories_updated before update on public.expense_categories
  for each row execute function public.pp_set_updated_at();
create trigger expense_categories_author before insert or update on public.expense_categories
  for each row execute function public.pp_stamp_author();

insert into public.expense_categories (name, slug, icon, is_system, sort_order) values
  ('Vet visits', 'vet_visits', 'stethoscope', true, 10),
  ('Medication', 'medication', 'pill', true, 20),
  ('Food', 'food', 'bowl', true, 30),
  ('Grooming', 'grooming', 'scissors', true, 40),
  ('Insurance premiums', 'insurance_premiums', 'shield', true, 50),
  ('Supplies', 'supplies', 'package', true, 60),
  ('Preventive care', 'preventive_care', 'syringe', true, 70),
  ('Emergency care', 'emergency_care', 'siren', true, 80),
  ('Other', 'other', 'tag', true, 90);

-- ── Vet estimates (declared before expenses, which may link to one) ───────────
create table public.vet_estimates (
  id                   uuid primary key default gen_random_uuid(),
  household_id         uuid not null references public.households (id) on delete cascade,
  pet_id               uuid not null references public.pets (id) on delete cascade,
  doc_kind             text not null check (doc_kind in ('estimate', 'itemized_bill', 'final_invoice', 'treatment_breakdown')),
  title                text check (char_length(title) <= 120),
  document_id          uuid references public.pet_documents (id) on delete set null,
  clinic_contact_id    uuid references public.contacts (id) on delete set null,
  clinic_name          text check (char_length(clinic_name) <= 160),
  document_date        date,
  subtotal_cents       bigint check (subtotal_cents >= 0),
  tax_cents            bigint check (tax_cents >= 0),
  fees_cents           bigint check (fees_cents >= 0),
  discount_cents       bigint check (discount_cents >= 0),
  total_cents          bigint check (total_cents >= 0),
  total_low_cents      bigint check (total_low_cents >= 0),
  total_high_cents     bigint check (total_high_cents >= 0),
  payment_terms        text check (char_length(payment_terms) <= 1000),
  exclusions           text check (char_length(exclusions) <= 2000),
  notes                text check (char_length(notes) <= 4000),
  provenance           public.pp_provenance not null default 'owner_entered',
  confirmed            boolean not null default false,
  confirmed_by         uuid references public.profiles (id) on delete set null,
  confirmed_at         timestamptz,
  related_estimate_id  uuid references public.vet_estimates (id) on delete set null,
  created_by           uuid references public.profiles (id) on delete set null,
  updated_by           uuid references public.profiles (id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  check (total_low_cents is null or total_high_cents is null or total_low_cents <= total_high_cents),
  check (not confirmed or confirmed_at is not null),
  check (related_estimate_id is null or related_estimate_id <> id)
);
create index vet_estimates_pet_idx on public.vet_estimates (pet_id, document_date desc);
create index vet_estimates_household_idx on public.vet_estimates (household_id, created_at desc);
create unique index vet_estimates_document_once on public.vet_estimates (document_id) where document_id is not null;
create trigger vet_estimates_updated before update on public.vet_estimates
  for each row execute function public.pp_set_updated_at();
create trigger vet_estimates_author before insert or update on public.vet_estimates
  for each row execute function public.pp_stamp_author();
create trigger vet_estimates_pet_household before insert or update on public.vet_estimates
  for each row execute function public.pp_enforce_pet_household();
create trigger vet_estimates_no_household_change before update on public.vet_estimates
  for each row execute function public.pp_prevent_household_change();
create trigger vet_estimates_document before insert or update on public.vet_estimates
  for each row execute function public.pp_enforce_document_link('document_id');
create trigger vet_estimates_gate before insert on public.vet_estimates
  for each row execute function public.pp_gate_feature('vetBillRescue', 'Vet Bill Rescue is part of the Plus and Family plans.');
create trigger vet_estimates_audit after insert or update or delete on public.vet_estimates
  for each row execute function public.pp_audit_row_change('vet_estimate');

-- The related estimate must be for the same pet.
create or replace function public.pp_enforce_related_estimate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.related_estimate_id is not null and not exists (
       select 1 from public.vet_estimates e where e.id = new.related_estimate_id and e.pet_id = new.pet_id) then
    raise exception 'The original estimate must be for the same pet' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger vet_estimates_related before insert or update on public.vet_estimates
  for each row execute function public.pp_enforce_related_estimate();

create table public.vet_estimate_items (
  id                  uuid primary key default gen_random_uuid(),
  household_id        uuid not null references public.households (id) on delete cascade,
  estimate_id         uuid not null references public.vet_estimates (id) on delete cascade,
  line_no             int not null check (line_no between 1 and 500),
  description_verbatim text not null check (char_length(btrim(description_verbatim)) between 1 and 300),
  category            text not null default 'other' check (category in (
                        'exam_consult', 'diagnostics_lab', 'imaging', 'procedure', 'surgery', 'anesthesia',
                        'hospitalization', 'medication', 'supplies', 'fee', 'tax', 'discount', 'other')),
  quantity            numeric(10, 2) check (quantity >= 0),
  unit_price_cents    bigint check (unit_price_cents >= 0),
  amount_cents        bigint check (amount_cents >= 0),
  amount_low_cents    bigint check (amount_low_cents >= 0),
  amount_high_cents   bigint check (amount_high_cents >= 0),
  is_optional         boolean,
  is_declined         boolean,
  provenance          public.pp_provenance not null default 'owner_entered',
  confidence          numeric(4, 3) check (confidence between 0 and 1),
  confirmed           boolean not null default false,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  check (amount_low_cents is null or amount_high_cents is null or amount_low_cents <= amount_high_cents),
  unique (estimate_id, line_no) deferrable initially deferred
);
create index vet_estimate_items_estimate_idx on public.vet_estimate_items (estimate_id, line_no);
create trigger vet_estimate_items_updated before update on public.vet_estimate_items
  for each row execute function public.pp_set_updated_at();

create or replace function public.pp_enforce_item_estimate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.vet_estimates e where e.id = new.estimate_id and e.household_id = new.household_id) then
    raise exception 'Estimate does not belong to this household' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger vet_estimate_items_household before insert or update on public.vet_estimate_items
  for each row execute function public.pp_enforce_item_estimate();

-- Plain-English explanation output (stored so it isn't regenerated on every view).
create table public.vet_bill_analyses (
  id                        uuid primary key default gen_random_uuid(),
  household_id              uuid not null references public.households (id) on delete cascade,
  estimate_id               uuid not null references public.vet_estimates (id) on delete cascade,
  method                    text not null check (method in ('glossary', 'ai')),
  model                     text check (char_length(model) <= 80),
  prompt_version            text not null check (char_length(prompt_version) <= 40),
  item_explanations         jsonb not null default '[]',
  unclear_items             jsonb not null default '[]',
  possible_duplicates       jsonb not null default '[]',
  estimate_vs_invoice_diff  jsonb,
  safety_flags              jsonb not null default '{}',
  created_by                uuid references public.profiles (id) on delete set null,
  created_at                timestamptz not null default now()
);
create index vet_bill_analyses_estimate_idx on public.vet_bill_analyses (estimate_id, created_at desc);

create table public.estimate_comparisons (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households (id) on delete cascade,
  pet_id        uuid not null references public.pets (id) on delete cascade,
  title         text not null check (char_length(btrim(title)) between 1 and 120),
  estimate_ids  uuid[] not null check (cardinality(estimate_ids) between 2 and 4),
  notes         text check (char_length(notes) <= 4000),
  created_by    uuid references public.profiles (id) on delete set null,
  updated_by    uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index estimate_comparisons_pet_idx on public.estimate_comparisons (pet_id, created_at desc);
create trigger estimate_comparisons_updated before update on public.estimate_comparisons
  for each row execute function public.pp_set_updated_at();
create trigger estimate_comparisons_author before insert or update on public.estimate_comparisons
  for each row execute function public.pp_stamp_author();
create trigger estimate_comparisons_pet_household before insert or update on public.estimate_comparisons
  for each row execute function public.pp_enforce_pet_household();

-- Every estimate in a comparison must be for the comparison's pet.
create or replace function public.pp_enforce_comparison_estimates()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(distinct x) from unnest(new.estimate_ids) x) <> cardinality(new.estimate_ids) then
    raise exception 'Each estimate can be in a comparison once' using errcode = '23514';
  end if;
  if exists (select 1 from unnest(new.estimate_ids) x
              where not exists (select 1 from public.vet_estimates e where e.id = x and e.pet_id = new.pet_id)) then
    raise exception 'Compare estimates for the same pet' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger estimate_comparisons_estimates before insert or update on public.estimate_comparisons
  for each row execute function public.pp_enforce_comparison_estimates();
create trigger estimate_comparisons_audit after insert or update or delete on public.estimate_comparisons
  for each row execute function public.pp_audit_row_change('estimate_comparison');

create table public.vet_question_lists (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households (id) on delete cascade,
  pet_id        uuid not null references public.pets (id) on delete cascade,
  context_type  text not null check (context_type in ('estimate', 'comparison', 'general')),
  context_id    uuid,
  title         text not null check (char_length(btrim(title)) between 1 and 120),
  questions     jsonb not null default '[]' check (jsonb_typeof(questions) = 'array' and jsonb_array_length(questions) <= 60),
  created_by    uuid references public.profiles (id) on delete set null,
  updated_by    uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check ((context_type = 'general') = (context_id is null))
);
create index vet_question_lists_pet_idx on public.vet_question_lists (pet_id, updated_at desc);
create unique index vet_question_lists_context_once on public.vet_question_lists (context_type, context_id) where context_id is not null;
create trigger vet_question_lists_updated before update on public.vet_question_lists
  for each row execute function public.pp_set_updated_at();
create trigger vet_question_lists_author before insert or update on public.vet_question_lists
  for each row execute function public.pp_stamp_author();
create trigger vet_question_lists_pet_household before insert or update on public.vet_question_lists
  for each row execute function public.pp_enforce_pet_household();

-- ── Expenses ────────────────────────────────────────────────────────────────
create table public.expenses (
  id                  uuid primary key default gen_random_uuid(),
  household_id        uuid not null references public.households (id) on delete cascade,
  pet_id              uuid references public.pets (id) on delete cascade,   -- null = shared by the household
  kind                public.pp_expense_kind not null default 'actual',
  amount_cents        bigint not null check (amount_cents between 0 and 100000000),
  currency            char(3) not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  spent_on            date not null,
  category_id         uuid not null references public.expense_categories (id) on delete restrict,
  provider            text check (char_length(provider) <= 160),
  description         text check (char_length(description) <= 1000),
  payment_notes       text check (char_length(payment_notes) <= 1000),
  receipt_document_id uuid references public.pet_documents (id) on delete set null,
  vet_estimate_id     uuid references public.vet_estimates (id) on delete set null,
  provenance          public.pp_provenance not null default 'owner_entered',
  source_document_id  uuid references public.pet_documents (id) on delete set null,
  created_by          uuid references public.profiles (id) on delete set null,
  updated_by          uuid references public.profiles (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index expenses_household_idx on public.expenses (household_id, spent_on desc);
create index expenses_pet_idx on public.expenses (pet_id, spent_on);
create index expenses_category_idx on public.expenses (category_id);
create unique index expenses_from_document_once on public.expenses (source_document_id)
  where source_document_id is not null and kind = 'actual';
create trigger expenses_updated before update on public.expenses
  for each row execute function public.pp_set_updated_at();
create trigger expenses_author before insert or update on public.expenses
  for each row execute function public.pp_stamp_author();
create trigger expenses_pet_household before insert or update on public.expenses
  for each row execute function public.pp_enforce_optional_pet_household();
create trigger expenses_no_household_change before update on public.expenses
  for each row execute function public.pp_prevent_household_change();
create trigger expenses_receipt before insert or update on public.expenses
  for each row execute function public.pp_enforce_document_link('receipt_document_id');
create trigger expenses_gate before insert on public.expenses
  for each row execute function public.pp_gate_feature('expenses', 'Pet Wallet is part of the Plus and Family plans.');
create trigger expenses_audit after insert or update or delete on public.expenses
  for each row execute function public.pp_audit_row_change('expense');

-- The category must be built in or this household's own.
create or replace function public.pp_enforce_expense_category()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.expense_categories c
                  where c.id = new.category_id and (c.household_id is null or c.household_id = new.household_id)) then
    raise exception 'Unknown category' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger expenses_category before insert or update on public.expenses
  for each row execute function public.pp_enforce_expense_category();

-- ── Insurance ───────────────────────────────────────────────────────────────
create table public.insurance_policies (
  id                      uuid primary key default gen_random_uuid(),
  household_id            uuid not null references public.households (id) on delete cascade,
  pet_id                  uuid not null references public.pets (id) on delete cascade,
  insurer_name            text not null check (char_length(btrim(insurer_name)) between 1 and 120),
  insurer_contact_id      uuid references public.contacts (id) on delete set null,
  plan_name               text check (char_length(plan_name) <= 120),
  policy_number           text check (char_length(policy_number) <= 80),
  start_date              date,
  renewal_date            date,
  premium_cents           bigint check (premium_cents between 0 and 10000000),
  premium_interval        text check (premium_interval in ('monthly', 'quarterly', 'annual')),
  deductible_cents        bigint check (deductible_cents between 0 and 10000000),
  deductible_type         text check (deductible_type in ('annual', 'per_condition', 'per_incident', 'other')),
  reimbursement_rate_pct  numeric(5, 2) check (reimbursement_rate_pct between 0 and 100),
  annual_limit_cents      bigint check (annual_limit_cents >= 0),
  coverage_details        text check (char_length(coverage_details) <= 4000),
  reimbursement_info      text check (char_length(reimbursement_info) <= 2000),
  notes                   text check (char_length(notes) <= 2000),
  status                  text not null default 'active' check (status in ('active', 'ended')),
  renewal_lead_days       int not null default 14 check (renewal_lead_days between 0 and 90),
  renewal_reminder_id     uuid references public.reminders (id) on delete set null,
  provenance              public.pp_provenance not null default 'owner_entered',
  source_document_id      uuid references public.pet_documents (id) on delete set null,
  created_by              uuid references public.profiles (id) on delete set null,
  updated_by              uuid references public.profiles (id) on delete set null,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  check (renewal_date is null or start_date is null or renewal_date >= start_date),
  check ((premium_cents is null) = (premium_interval is null))
);
create index insurance_policies_pet_idx on public.insurance_policies (pet_id);
create trigger insurance_policies_updated before update on public.insurance_policies
  for each row execute function public.pp_set_updated_at();
create trigger insurance_policies_author before insert or update on public.insurance_policies
  for each row execute function public.pp_stamp_author();
create trigger insurance_policies_pet_household before insert or update on public.insurance_policies
  for each row execute function public.pp_enforce_pet_household();
create trigger insurance_policies_no_household_change before update on public.insurance_policies
  for each row execute function public.pp_prevent_household_change();
create trigger insurance_policies_gate before insert on public.insurance_policies
  for each row execute function public.pp_gate_feature('insurance', 'The insurance organizer is part of the Family plan.');
create trigger insurance_policies_audit after insert or update or delete on public.insurance_policies
  for each row execute function public.pp_audit_row_change('insurance_policy');

-- Documents kept with a policy (the policy wording, declarations page…).
create table public.insurance_policy_documents (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households (id) on delete cascade,
  policy_id     uuid not null references public.insurance_policies (id) on delete cascade,
  document_id   uuid not null references public.pet_documents (id) on delete cascade,
  created_at    timestamptz not null default now(),
  unique (policy_id, document_id)
);

create table public.insurance_claims (
  id                       uuid primary key default gen_random_uuid(),
  household_id             uuid not null references public.households (id) on delete cascade,
  pet_id                   uuid not null references public.pets (id) on delete cascade,
  policy_id                uuid references public.insurance_policies (id) on delete set null,
  title                    text not null check (char_length(btrim(title)) between 1 and 120),
  claim_reference          text check (char_length(claim_reference) <= 80),
  claim_date               date,
  incident_date            date,
  claimed_amount_cents     bigint check (claimed_amount_cents between 0 and 100000000),
  reimbursed_amount_cents  bigint check (reimbursed_amount_cents between 0 and 100000000),
  status                   public.pp_claim_status not null default 'draft',
  status_updated_at        timestamptz not null default now(),
  notes                    text check (char_length(notes) <= 4000),
  created_by               uuid references public.profiles (id) on delete set null,
  updated_by               uuid references public.profiles (id) on delete set null,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);
create index insurance_claims_pet_idx on public.insurance_claims (pet_id, claim_date desc);
create index insurance_claims_policy_idx on public.insurance_claims (policy_id);
create trigger insurance_claims_updated before update on public.insurance_claims
  for each row execute function public.pp_set_updated_at();
create trigger insurance_claims_author before insert or update on public.insurance_claims
  for each row execute function public.pp_stamp_author();
create trigger insurance_claims_pet_household before insert or update on public.insurance_claims
  for each row execute function public.pp_enforce_pet_household();
create trigger insurance_claims_no_household_change before update on public.insurance_claims
  for each row execute function public.pp_prevent_household_change();
create trigger insurance_claims_gate before insert on public.insurance_claims
  for each row execute function public.pp_gate_feature('claimPack', 'Insurance claims and the Claim Pack Builder are part of the Family plan.');
create trigger insurance_claims_audit after insert or update or delete on public.insurance_claims
  for each row execute function public.pp_audit_row_change('insurance_claim');

-- Status changes get their own timestamp; the policy must be the same pet's.
create or replace function public.pp_claim_bookkeeping()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.policy_id is not null and not exists (
       select 1 from public.insurance_policies p where p.id = new.policy_id and p.pet_id = new.pet_id) then
    raise exception 'That policy is for a different pet' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    new.status_updated_at := now();
  end if;
  return new;
end;
$$;
create trigger insurance_claims_bookkeeping before insert or update on public.insurance_claims
  for each row execute function public.pp_claim_bookkeeping();

-- Documents in a claim pack, in the order they'll appear.
create table public.claim_documents (
  id              uuid primary key default gen_random_uuid(),
  household_id    uuid not null references public.households (id) on delete cascade,
  claim_id        uuid not null references public.insurance_claims (id) on delete cascade,
  document_id     uuid not null references public.pet_documents (id) on delete cascade,
  role            text not null check (role in ('invoice', 'medical_record', 'prescription', 'other')),
  sort_order      int not null default 0 check (sort_order between 0 and 1000),
  checklist_done  boolean not null default false,
  created_at      timestamptz not null default now(),
  unique (claim_id, document_id)
);
create index claim_documents_claim_idx on public.claim_documents (claim_id, sort_order);

-- Linked documents must be the claim's / policy's own pet's.
create or replace function public.pp_enforce_linked_pet_document()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pet uuid;
begin
  execute format('select pet_id from public.%I where id = $1', tg_argv[0])
    into v_pet using (to_jsonb(new) ->> tg_argv[1])::uuid;
  if v_pet is null or not exists (
       select 1 from public.pet_documents d where d.id = new.document_id and d.pet_id = v_pet and d.household_id = new.household_id) then
    raise exception 'That document belongs to another pet or household' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger claim_documents_pet before insert or update on public.claim_documents
  for each row execute function public.pp_enforce_linked_pet_document('insurance_claims', 'claim_id');
create trigger insurance_policy_documents_pet before insert or update on public.insurance_policy_documents
  for each row execute function public.pp_enforce_linked_pet_document('insurance_policies', 'policy_id');

-- ── Financial assistance directory (global, curated by PawPilot staff) ─────────
-- Users only ever see listings a person has verified (status 'active'). Candidates gathered by
-- research start as 'unverified' and stay invisible until a directory editor checks the sources.
create table public.financial_assistance_programs (
  id                        uuid primary key default gen_random_uuid(),
  slug                      text not null unique check (slug ~ '^[a-z0-9-]{2,80}$'),
  name                      text not null check (char_length(btrim(name)) between 1 and 160),
  organization              text not null check (char_length(btrim(organization)) between 1 and 160),
  program_type              text not null check (program_type in (
                              'nonprofit_assistance', 'emergency_assistance', 'low_cost_clinic', 'teaching_hospital',
                              'payment_plan', 'breed_specific', 'condition_specific', 'local_resource', 'other')),
  description               text not null check (char_length(btrim(description)) between 1 and 2000),
  website_url               text not null check (website_url ~ '^https://'),
  application_url           text check (application_url ~ '^https://'),
  phone                     text check (char_length(phone) <= 40),
  email                     text check (char_length(email) <= 160),
  address                   text check (char_length(address) <= 300),
  city                      text check (char_length(city) <= 80),
  state                     char(2) check (state ~ '^[A-Z]{2}$'),
  latitude                  numeric(8, 5) check (latitude between -90 and 90),
  longitude                 numeric(8, 5) check (longitude between -180 and 180),
  coverage_scope            text not null check (coverage_scope in ('national', 'state', 'regional', 'local')),
  service_states            char(2)[] not null default '{}',
  service_radius_miles      int check (service_radius_miles between 1 and 500),
  eligibility               text check (char_length(eligibility) <= 2000),
  application_requirements  text check (char_length(application_requirements) <= 2000),
  species                   text[] not null default '{dog,cat}',
  source_urls               text[] not null check (cardinality(source_urls) between 1 and 10),
  status                    text not null default 'unverified' check (status in ('active', 'paused', 'unverified', 'retired')),
  last_verified_at          timestamptz,
  verified_by               uuid references public.profiles (id) on delete set null,
  verification_notes        text check (char_length(verification_notes) <= 2000),
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now(),
  -- A listing can't be shown without a person having checked it.
  check (status <> 'active' or last_verified_at is not null),
  check (coverage_scope <> 'state' or cardinality(service_states) >= 1),
  check (coverage_scope not in ('local', 'regional') or (latitude is not null and longitude is not null) or cardinality(service_states) >= 1)
);
create index financial_assistance_programs_status_idx on public.financial_assistance_programs (status, program_type);
create trigger financial_assistance_programs_updated before update on public.financial_assistance_programs
  for each row execute function public.pp_set_updated_at();

-- What someone reported as wrong or outdated about a listing.
create table public.program_issue_reports (
  id            uuid primary key default gen_random_uuid(),
  program_id    uuid not null references public.financial_assistance_programs (id) on delete cascade,
  reported_by   uuid references public.profiles (id) on delete set null default auth.uid(),
  kind          text not null check (kind in ('outdated', 'wrong_contact', 'closed', 'eligibility_changed', 'other')),
  note          text check (char_length(note) <= 1000),
  status        text not null default 'open' check (status in ('open', 'resolved', 'dismissed')),
  resolved_by   uuid references public.profiles (id) on delete set null,
  resolved_at   timestamptz,
  created_at    timestamptz not null default now()
);
create index program_issue_reports_open_idx on public.program_issue_reports (status, created_at);

-- ── Assistance applications (on every plan) ──────────────────────────────────
create table public.assistance_applications (
  id                     uuid primary key default gen_random_uuid(),
  household_id           uuid not null references public.households (id) on delete cascade,
  pet_id                 uuid references public.pets (id) on delete cascade,
  program_id             uuid references public.financial_assistance_programs (id) on delete set null,
  program_snapshot       jsonb not null,   -- name/contact/requirements as saved (survives directory edits)
  status                 public.pp_application_status not null default 'saved',
  checklist              jsonb not null default '[]' check (jsonb_typeof(checklist) = 'array' and jsonb_array_length(checklist) <= 50),
  applied_on             date,
  decision_on            date,
  follow_up_on           date,
  amount_requested_cents bigint check (amount_requested_cents between 0 and 100000000),
  amount_received_cents  bigint check (amount_received_cents between 0 and 100000000),
  contact_name           text check (char_length(contact_name) <= 120),
  contact_phone          text check (char_length(contact_phone) <= 40),
  contact_email          text check (char_length(contact_email) <= 160),
  notes                  text check (char_length(notes) <= 4000),
  follow_up_reminder_id  uuid references public.reminders (id) on delete set null,
  created_by             uuid references public.profiles (id) on delete set null,
  updated_by             uuid references public.profiles (id) on delete set null,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);
create index assistance_applications_household_idx on public.assistance_applications (household_id, updated_at desc);
create trigger assistance_applications_updated before update on public.assistance_applications
  for each row execute function public.pp_set_updated_at();
create trigger assistance_applications_author before insert or update on public.assistance_applications
  for each row execute function public.pp_stamp_author();
create trigger assistance_applications_pet_household before insert or update on public.assistance_applications
  for each row execute function public.pp_enforce_optional_pet_household();
create trigger assistance_applications_no_household_change before update on public.assistance_applications
  for each row execute function public.pp_prevent_household_change();
create trigger assistance_applications_audit after insert or update or delete on public.assistance_applications
  for each row execute function public.pp_audit_row_change('assistance_application');

create table public.assistance_application_documents (
  id              uuid primary key default gen_random_uuid(),
  household_id    uuid not null references public.households (id) on delete cascade,
  application_id  uuid not null references public.assistance_applications (id) on delete cascade,
  document_id     uuid not null references public.pet_documents (id) on delete cascade,
  role            text not null check (role in ('invoice', 'estimate', 'medical_record', 'income_proof', 'other')),
  sort_order      int not null default 0 check (sort_order between 0 and 1000),
  created_at      timestamptz not null default now(),
  unique (application_id, document_id)
);
create trigger assistance_application_documents_household before insert or update on public.assistance_application_documents
  for each row execute function public.pp_enforce_document_link('document_id');

-- ── Out-of-pocket planning (M24-G) ──────────────────────────────────────────
create table public.vet_cost_cases (
  id                         uuid primary key default gen_random_uuid(),
  household_id               uuid not null references public.households (id) on delete cascade,
  pet_id                     uuid not null references public.pets (id) on delete cascade,
  title                      text not null check (char_length(btrim(title)) between 1 and 120),
  estimate_id                uuid references public.vet_estimates (id) on delete set null,
  final_invoice_id           uuid references public.vet_estimates (id) on delete set null,
  insurance_claim_id         uuid references public.insurance_claims (id) on delete set null,
  assistance_application_id  uuid references public.assistance_applications (id) on delete set null,
  -- Owner-entered figures (used when nothing is linked, or to override what's linked).
  estimated_cents            bigint check (estimated_cents >= 0),
  billed_cents               bigint check (billed_cents >= 0),
  insurance_reimbursed_cents bigint check (insurance_reimbursed_cents >= 0),
  assistance_received_cents  bigint check (assistance_received_cents >= 0),
  paid_cents                 bigint check (paid_cents >= 0),
  notes                      text check (char_length(notes) <= 4000),
  created_by                 uuid references public.profiles (id) on delete set null,
  updated_by                 uuid references public.profiles (id) on delete set null,
  created_at                 timestamptz not null default now(),
  updated_at                 timestamptz not null default now()
);
create index vet_cost_cases_pet_idx on public.vet_cost_cases (pet_id, updated_at desc);
create trigger vet_cost_cases_updated before update on public.vet_cost_cases
  for each row execute function public.pp_set_updated_at();
create trigger vet_cost_cases_author before insert or update on public.vet_cost_cases
  for each row execute function public.pp_stamp_author();
create trigger vet_cost_cases_pet_household before insert or update on public.vet_cost_cases
  for each row execute function public.pp_enforce_pet_household();
create trigger vet_cost_cases_gate before insert on public.vet_cost_cases
  for each row execute function public.pp_gate_feature('vetBillRescue', 'Vet Bill Rescue is part of the Plus and Family plans.');
create trigger vet_cost_cases_audit after insert or update or delete on public.vet_cost_cases
  for each row execute function public.pp_audit_row_change('vet_cost_case');

-- ── Cost forecast (M19) ─────────────────────────────────────────────────────
create table public.cost_forecasts (
  id              uuid primary key default gen_random_uuid(),
  household_id    uuid not null references public.households (id) on delete cascade,
  pet_id          uuid references public.pets (id) on delete cascade,
  name            text not null check (char_length(btrim(name)) between 1 and 80),
  horizon_months  int not null default 12 check (horizon_months between 1 and 36),
  created_by      uuid references public.profiles (id) on delete set null,
  updated_by      uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create trigger cost_forecasts_updated before update on public.cost_forecasts
  for each row execute function public.pp_set_updated_at();
create trigger cost_forecasts_author before insert or update on public.cost_forecasts
  for each row execute function public.pp_stamp_author();
create trigger cost_forecasts_pet_household before insert or update on public.cost_forecasts
  for each row execute function public.pp_enforce_optional_pet_household();
create trigger cost_forecasts_gate before insert on public.cost_forecasts
  for each row execute function public.pp_gate_feature('expenses', 'The cost forecast is part of the Plus and Family plans.');

create table public.cost_forecast_items (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households (id) on delete cascade,
  forecast_id   uuid not null references public.cost_forecasts (id) on delete cascade,
  pet_id        uuid references public.pets (id) on delete cascade,
  category_id   uuid not null references public.expense_categories (id) on delete restrict,
  label         text not null check (char_length(btrim(label)) between 1 and 120),
  amount_cents  bigint not null check (amount_cents between 0 and 100000000),
  frequency     text not null check (frequency in ('once', 'weekly', 'monthly', 'quarterly', 'yearly')),
  starts_on     date not null,
  ends_on       date,
  source        text not null default 'owner' check (source in ('owner', 'recurring_expense', 'medication', 'insurance_premium', 'preventive_care', 'known_upcoming')),
  source_id     uuid,
  notes         text check (char_length(notes) <= 500),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (ends_on is null or ends_on >= starts_on)
);
create index cost_forecast_items_forecast_idx on public.cost_forecast_items (forecast_id);
create trigger cost_forecast_items_updated before update on public.cost_forecast_items
  for each row execute function public.pp_set_updated_at();
create trigger cost_forecast_items_pet_household before insert or update on public.cost_forecast_items
  for each row execute function public.pp_enforce_optional_pet_household();
create trigger cost_forecast_items_category before insert or update on public.cost_forecast_items
  for each row execute function public.pp_enforce_expense_category();

-- ── Row-level security ──────────────────────────────────────────────────────
alter table public.expense_categories enable row level security;
alter table public.expenses enable row level security;
alter table public.insurance_policies enable row level security;
alter table public.insurance_policy_documents enable row level security;
alter table public.insurance_claims enable row level security;
alter table public.claim_documents enable row level security;
alter table public.vet_estimates enable row level security;
alter table public.vet_estimate_items enable row level security;
alter table public.vet_bill_analyses enable row level security;
alter table public.estimate_comparisons enable row level security;
alter table public.vet_question_lists enable row level security;
alter table public.financial_assistance_programs enable row level security;
alter table public.program_issue_reports enable row level security;
alter table public.assistance_applications enable row level security;
alter table public.assistance_application_documents enable row level security;
alter table public.vet_cost_cases enable row level security;
alter table public.cost_forecasts enable row level security;
alter table public.cost_forecast_items enable row level security;
revoke all on public.expense_categories, public.expenses, public.insurance_policies,
  public.insurance_policy_documents, public.insurance_claims, public.claim_documents,
  public.vet_estimates, public.vet_estimate_items, public.vet_bill_analyses,
  public.estimate_comparisons, public.vet_question_lists, public.financial_assistance_programs,
  public.program_issue_reports, public.assistance_applications,
  public.assistance_application_documents, public.vet_cost_cases, public.cost_forecasts,
  public.cost_forecast_items
  from anon, authenticated;

-- Categories: built-in ones for everyone signed in; a household's own for its members.
grant select, insert, update on public.expense_categories to authenticated;
create policy "expense_categories: read"
  on public.expense_categories for select to authenticated
  using (household_id is null or public.pp_is_household_member(household_id));
create policy "expense_categories: add own"
  on public.expense_categories for insert to authenticated
  with check (household_id is not null and not is_system
              and public.pp_can_money(household_id, null, 'manage_expenses'));
create policy "expense_categories: change own"
  on public.expense_categories for update to authenticated
  using (household_id is not null and public.pp_can_money(household_id, null, 'manage_expenses'))
  with check (household_id is not null and not is_system);

-- Expenses.
grant select, insert, update, delete on public.expenses to authenticated;
create policy "expenses: read" on public.expenses for select to authenticated
  using (public.pp_can_money(household_id, pet_id, 'view_expenses'));
create policy "expenses: add" on public.expenses for insert to authenticated
  with check (public.pp_can_money(household_id, pet_id, 'manage_expenses'));
create policy "expenses: change" on public.expenses for update to authenticated
  using (public.pp_can_money(household_id, pet_id, 'manage_expenses'))
  with check (public.pp_can_money(household_id, pet_id, 'manage_expenses'));
create policy "expenses: delete" on public.expenses for delete to authenticated
  using (public.pp_can_money(household_id, pet_id, 'manage_expenses'));

-- Insurance: needs "view insurance"; changes also need "manage expenses".
grant select, insert, update, delete on public.insurance_policies, public.insurance_claims to authenticated;
create policy "insurance_policies: read" on public.insurance_policies for select to authenticated
  using (public.pp_has_pet_perm(pet_id, 'view_insurance'));
create policy "insurance_policies: add" on public.insurance_policies for insert to authenticated
  with check (public.pp_has_pet_perm(pet_id, 'view_insurance') and public.pp_has_pet_perm(pet_id, 'manage_expenses'));
create policy "insurance_policies: change" on public.insurance_policies for update to authenticated
  using (public.pp_has_pet_perm(pet_id, 'view_insurance') and public.pp_has_pet_perm(pet_id, 'manage_expenses'))
  with check (public.pp_has_pet_perm(pet_id, 'view_insurance') and public.pp_has_pet_perm(pet_id, 'manage_expenses'));
create policy "insurance_policies: delete" on public.insurance_policies for delete to authenticated
  using (public.pp_has_pet_perm(pet_id, 'view_insurance') and public.pp_has_pet_perm(pet_id, 'manage_expenses'));
create policy "insurance_claims: read" on public.insurance_claims for select to authenticated
  using (public.pp_has_pet_perm(pet_id, 'view_insurance'));
create policy "insurance_claims: add" on public.insurance_claims for insert to authenticated
  with check (public.pp_has_pet_perm(pet_id, 'view_insurance') and public.pp_has_pet_perm(pet_id, 'manage_expenses'));
create policy "insurance_claims: change" on public.insurance_claims for update to authenticated
  using (public.pp_has_pet_perm(pet_id, 'view_insurance') and public.pp_has_pet_perm(pet_id, 'manage_expenses'))
  with check (public.pp_has_pet_perm(pet_id, 'view_insurance') and public.pp_has_pet_perm(pet_id, 'manage_expenses'));
create policy "insurance_claims: delete" on public.insurance_claims for delete to authenticated
  using (public.pp_has_pet_perm(pet_id, 'view_insurance') and public.pp_has_pet_perm(pet_id, 'manage_expenses'));

-- Linked documents: visible with the parent (RLS on the parent applies inside the subquery)
-- and with "see documents" on the pet.
grant select, insert, update, delete on public.claim_documents, public.insurance_policy_documents to authenticated;
create policy "claim_documents: read" on public.claim_documents for select to authenticated
  using (exists (select 1 from public.insurance_claims c where c.id = claim_id)
         and exists (select 1 from public.pet_documents d where d.id = document_id));
create policy "claim_documents: write" on public.claim_documents for all to authenticated
  using (exists (select 1 from public.insurance_claims c where c.id = claim_id
                  and public.pp_has_pet_perm(c.pet_id, 'manage_expenses')))
  with check (exists (select 1 from public.insurance_claims c where c.id = claim_id
                       and public.pp_has_pet_perm(c.pet_id, 'manage_expenses'))
              and exists (select 1 from public.pet_documents d where d.id = document_id));
create policy "insurance_policy_documents: read" on public.insurance_policy_documents for select to authenticated
  using (exists (select 1 from public.insurance_policies p where p.id = policy_id)
         and exists (select 1 from public.pet_documents d where d.id = document_id));
create policy "insurance_policy_documents: write" on public.insurance_policy_documents for all to authenticated
  using (exists (select 1 from public.insurance_policies p where p.id = policy_id
                  and public.pp_has_pet_perm(p.pet_id, 'manage_expenses')))
  with check (exists (select 1 from public.insurance_policies p where p.id = policy_id
                       and public.pp_has_pet_perm(p.pet_id, 'manage_expenses'))
              and exists (select 1 from public.pet_documents d where d.id = document_id));

-- Vet Bill Rescue: money about a pet → "view / manage expenses" on that pet.
grant select, insert, update, delete on public.vet_estimates, public.vet_estimate_items,
  public.estimate_comparisons, public.vet_question_lists, public.vet_cost_cases to authenticated;
grant select on public.vet_bill_analyses to authenticated;
create policy "vet_estimates: read" on public.vet_estimates for select to authenticated
  using (public.pp_has_pet_perm(pet_id, 'view_expenses'));
create policy "vet_estimates: add" on public.vet_estimates for insert to authenticated
  with check (public.pp_has_pet_perm(pet_id, 'manage_expenses'));
create policy "vet_estimates: change" on public.vet_estimates for update to authenticated
  using (public.pp_has_pet_perm(pet_id, 'manage_expenses'))
  with check (public.pp_has_pet_perm(pet_id, 'manage_expenses'));
create policy "vet_estimates: delete" on public.vet_estimates for delete to authenticated
  using (public.pp_has_pet_perm(pet_id, 'manage_expenses'));
create policy "vet_estimate_items: read" on public.vet_estimate_items for select to authenticated
  using (exists (select 1 from public.vet_estimates e where e.id = estimate_id));
create policy "vet_estimate_items: write" on public.vet_estimate_items for all to authenticated
  using (exists (select 1 from public.vet_estimates e where e.id = estimate_id
                  and public.pp_has_pet_perm(e.pet_id, 'manage_expenses')))
  with check (exists (select 1 from public.vet_estimates e where e.id = estimate_id
                       and public.pp_has_pet_perm(e.pet_id, 'manage_expenses')));
-- Explanations are written by the server only (they carry the safety check).
create policy "vet_bill_analyses: read" on public.vet_bill_analyses for select to authenticated
  using (exists (select 1 from public.vet_estimates e where e.id = estimate_id));
create policy "estimate_comparisons: read" on public.estimate_comparisons for select to authenticated
  using (public.pp_has_pet_perm(pet_id, 'view_expenses'));
create policy "estimate_comparisons: write" on public.estimate_comparisons for all to authenticated
  using (public.pp_has_pet_perm(pet_id, 'manage_expenses'))
  with check (public.pp_has_pet_perm(pet_id, 'manage_expenses'));
create policy "vet_question_lists: read" on public.vet_question_lists for select to authenticated
  using (public.pp_has_pet_perm(pet_id, 'view_expenses'));
create policy "vet_question_lists: write" on public.vet_question_lists for all to authenticated
  using (public.pp_has_pet_perm(pet_id, 'manage_expenses'))
  with check (public.pp_has_pet_perm(pet_id, 'manage_expenses'));
create policy "vet_cost_cases: read" on public.vet_cost_cases for select to authenticated
  using (public.pp_has_pet_perm(pet_id, 'view_expenses'));
create policy "vet_cost_cases: write" on public.vet_cost_cases for all to authenticated
  using (public.pp_has_pet_perm(pet_id, 'manage_expenses'))
  with check (public.pp_has_pet_perm(pet_id, 'manage_expenses'));

-- Directory: verified listings for anyone signed in; everything else via the server (editors).
grant select on public.financial_assistance_programs to authenticated;
create policy "assistance programs: verified listings only"
  on public.financial_assistance_programs for select to authenticated
  using (status = 'active');
grant insert on public.program_issue_reports to authenticated;
create policy "program issue reports: anyone signed in can report a verified listing"
  on public.program_issue_reports for insert to authenticated
  with check (reported_by = (select auth.uid()) and status = 'open'
              and exists (select 1 from public.financial_assistance_programs p where p.id = program_id));

-- Applications: owner, or anyone with "manage expenses" on the pet (household-wide ones: see pp_can_money).
grant select, insert, update, delete on public.assistance_applications, public.assistance_application_documents to authenticated;
create policy "assistance_applications: read" on public.assistance_applications for select to authenticated
  using (public.pp_can_money(household_id, pet_id, 'view_expenses'));
create policy "assistance_applications: write" on public.assistance_applications for all to authenticated
  using (public.pp_can_money(household_id, pet_id, 'manage_expenses'))
  with check (public.pp_can_money(household_id, pet_id, 'manage_expenses'));
create policy "assistance_application_documents: read" on public.assistance_application_documents for select to authenticated
  using (exists (select 1 from public.assistance_applications a where a.id = application_id)
         and exists (select 1 from public.pet_documents d where d.id = document_id));
create policy "assistance_application_documents: write" on public.assistance_application_documents for all to authenticated
  using (exists (select 1 from public.assistance_applications a where a.id = application_id
                  and public.pp_can_money(a.household_id, a.pet_id, 'manage_expenses')))
  with check (exists (select 1 from public.assistance_applications a where a.id = application_id
                       and public.pp_can_money(a.household_id, a.pet_id, 'manage_expenses'))
              and exists (select 1 from public.pet_documents d where d.id = document_id));

-- Forecasts: like expenses.
grant select, insert, update, delete on public.cost_forecasts, public.cost_forecast_items to authenticated;
create policy "cost_forecasts: read" on public.cost_forecasts for select to authenticated
  using (public.pp_can_money(household_id, pet_id, 'view_expenses'));
create policy "cost_forecasts: write" on public.cost_forecasts for all to authenticated
  using (public.pp_can_money(household_id, pet_id, 'manage_expenses'))
  with check (public.pp_can_money(household_id, pet_id, 'manage_expenses'));
create policy "cost_forecast_items: read" on public.cost_forecast_items for select to authenticated
  using (exists (select 1 from public.cost_forecasts f where f.id = forecast_id)
         and public.pp_can_money(household_id, pet_id, 'view_expenses'));
create policy "cost_forecast_items: write" on public.cost_forecast_items for all to authenticated
  using (exists (select 1 from public.cost_forecasts f where f.id = forecast_id
                  and public.pp_can_money(f.household_id, f.pet_id, 'manage_expenses')))
  with check (exists (select 1 from public.cost_forecasts f where f.id = forecast_id
                       and f.household_id = cost_forecast_items.household_id
                       and public.pp_can_money(f.household_id, f.pet_id, 'manage_expenses')));

-- Audit entries for money rows keep a readable label.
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
    where key not in ('updated_at', 'updated_by', 'status_updated_at')
      and n.value is distinct from (to_jsonb(old) -> key);
    if v_changed is null then
      return new;
    end if;
    v_details := jsonb_build_object('changed_fields', to_jsonb(v_changed));
  end if;

  if tg_table_name = 'pets' then
    v_details := v_details || jsonb_build_object('pet_name', v_row ->> 'name');
  end if;
  if tg_table_name in ('pet_documents', 'care_tasks', 'care_handover_reports', 'insurance_claims',
                       'estimate_comparisons', 'vet_cost_cases', 'vet_estimates') then
    v_details := v_details || jsonb_build_object('title', coalesce(v_row ->> 'title', v_row ->> 'clinic_name'));
  end if;
  if tg_table_name = 'task_completions' then
    select t.pet_id, v_details || jsonb_build_object('title', t.title, 'status', v_row ->> 'status', 'has_note', (v_row ->> 'note') is not null)
      into v_pet, v_details
      from public.care_tasks t where t.id = (v_row ->> 'care_task_id')::uuid;
  end if;
  if tg_table_name = 'expenses' then
    v_details := v_details || jsonb_build_object(
      'kind', v_row ->> 'kind',
      'amount_cents', (v_row ->> 'amount_cents')::bigint,
      'category', (select c.name from public.expense_categories c where c.id = (v_row ->> 'category_id')::uuid));
  end if;
  if tg_table_name = 'insurance_policies' then
    v_details := v_details || jsonb_build_object('title', v_row ->> 'insurer_name');
  end if;
  if tg_table_name = 'insurance_claims' and tg_op = 'UPDATE'
     and (to_jsonb(new) ->> 'status') is distinct from (to_jsonb(old) ->> 'status') then
    v_details := v_details || jsonb_build_object('status', to_jsonb(new) ->> 'status');
  end if;
  if tg_table_name = 'assistance_applications' then
    v_details := v_details || jsonb_build_object('title', v_row -> 'program_snapshot' ->> 'name', 'status', v_row ->> 'status');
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
