-- Phase 7 — reports & additional features: Vet Visit Prep (M13), Pet Health Passport (M14),
-- Emergency Pet Card (M15), Lost Pet information pack (M23), life-stage checklists (M20), and share
-- links that can carry selected documents.
--
-- Report content itself is built on request from live, permission-checked data (nothing is copied
-- here except the owner's choices and words). Share links keep a frozen snapshot (Phase 5).

-- ── Helper: every id in a uuid[] column must be a document of this row's pet ───────────────────
create or replace function public.pp_enforce_pet_document_array()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[] := coalesce((select array_agg(x::uuid) from jsonb_array_elements_text(to_jsonb(new) -> tg_argv[0]) x), '{}');
begin
  if exists (select 1 from unnest(v_ids) i
              where not exists (select 1 from public.pet_documents d
                                 where d.id = i and d.pet_id = new.pet_id and d.household_id = new.household_id)) then
    raise exception 'A chosen document belongs to another pet or household' using errcode = '23514';
  end if;
  return new;
end;
$$;

-- ── Vet Visit Prep ──────────────────────────────────────────────────────────────────────────────
create table public.vet_visit_preps (
  id              uuid primary key default gen_random_uuid(),
  household_id    uuid not null references public.households (id) on delete cascade,
  pet_id          uuid not null references public.pets (id) on delete cascade,
  appointment_id  uuid references public.appointments (id) on delete set null,
  title           text not null check (char_length(btrim(title)) between 1 and 120),
  sections        jsonb not null default '{}'::jsonb check (jsonb_typeof(sections) = 'object'),
  observations    text check (char_length(observations) <= 4000),
  questions       jsonb not null default '[]'::jsonb check (jsonb_typeof(questions) = 'array' and jsonb_array_length(questions) <= 40),
  document_ids    uuid[] not null default '{}' check (cardinality(document_ids) <= 30),
  created_by      uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index vet_visit_preps_pet_idx on public.vet_visit_preps (pet_id, updated_at desc);
create trigger vet_visit_preps_updated before update on public.vet_visit_preps
  for each row execute function public.pp_set_updated_at();
create trigger vet_visit_preps_plan before insert on public.vet_visit_preps
  for each row execute function public.pp_gate_feature('vetVisitPrep', 'Vet Visit Prep is part of the Plus and Family plans.');
create trigger vet_visit_preps_docs before insert or update of document_ids on public.vet_visit_preps
  for each row execute function public.pp_enforce_pet_document_array('document_ids');

-- An appointment linked to a prep must be this pet's.
create or replace function public.pp_enforce_prep_appointment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.appointment_id is not null and not exists (
       select 1 from public.appointments a where a.id = new.appointment_id and a.pet_id = new.pet_id) then
    raise exception 'That appointment is for another pet' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger vet_visit_preps_appointment before insert or update of appointment_id on public.vet_visit_preps
  for each row execute function public.pp_enforce_prep_appointment();

-- ── Pet Health Passport (one per pet) ───────────────────────────────────────────────────────────
create table public.health_passports (
  id              uuid primary key default gen_random_uuid(),
  household_id    uuid not null references public.households (id) on delete cascade,
  pet_id          uuid not null unique references public.pets (id) on delete cascade,
  sections        text[] not null default '{profile,contacts,vet,allergies,medications,vaccinations,health}'
                    check (sections <@ array['profile','contacts','vet','allergies','medications','vaccinations','health','documents']),
  document_ids    uuid[] not null default '{}' check (cardinality(document_ids) <= 30),
  notes           text check (char_length(notes) <= 2000),
  updated_by      uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create trigger health_passports_updated before update on public.health_passports
  for each row execute function public.pp_set_updated_at();
create trigger health_passports_docs before insert or update of document_ids on public.health_passports
  for each row execute function public.pp_enforce_pet_document_array('document_ids');

-- ── Emergency Pet Card (one per pet) ────────────────────────────────────────────────────────────
create table public.emergency_cards (
  id                   uuid primary key default gen_random_uuid(),
  household_id         uuid not null references public.households (id) on delete cascade,
  pet_id               uuid not null unique references public.pets (id) on delete cascade,
  emergency_contacts   jsonb not null default '[]'::jsonb
                         check (jsonb_typeof(emergency_contacts) = 'array' and jsonb_array_length(emergency_contacts) <= 4),
  show_owner_phone     boolean not null default true,
  include_medications  boolean not null default true,
  include_allergies    boolean not null default true,
  important_notes      text check (char_length(important_notes) <= 600),
  updated_by           uuid references public.profiles (id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create trigger emergency_cards_updated before update on public.emergency_cards
  for each row execute function public.pp_set_updated_at();

-- ── Lost Pet information pack (one per pet) ─────────────────────────────────────────────────────
create table public.lost_pet_packs (
  id                       uuid primary key default gen_random_uuid(),
  household_id             uuid not null references public.households (id) on delete cascade,
  pet_id                   uuid not null unique references public.pets (id) on delete cascade,
  identifying_info         text check (char_length(identifying_info) <= 1000),
  last_seen                text check (char_length(last_seen) <= 300),
  show_microchip           boolean not null default true,
  show_owner_phone         boolean not null default true,
  show_owner_email         boolean not null default false,
  show_emergency_contacts  boolean not null default true,
  extra_contact            text check (char_length(extra_contact) <= 120),
  updated_by               uuid references public.profiles (id) on delete set null,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);
create trigger lost_pet_packs_updated before update on public.lost_pet_packs
  for each row execute function public.pp_set_updated_at();

-- ── Life-stage checklists ───────────────────────────────────────────────────────────────────────
create table public.life_stage_checklists (
  id                uuid primary key default gen_random_uuid(),
  household_id      uuid not null references public.households (id) on delete cascade,
  pet_id            uuid not null references public.pets (id) on delete cascade,
  life_stage        text not null check (life_stage in ('puppy','adult_dog','senior_dog','kitten','adult_cat','senior_cat')),
  template_version  int not null default 1,
  created_by        uuid references public.profiles (id) on delete set null,
  created_at        timestamptz not null default now(),
  unique (pet_id, life_stage)
);
create table public.checklist_items (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null references public.households (id) on delete cascade,
  checklist_id   uuid not null references public.life_stage_checklists (id) on delete cascade,
  template_key   text check (char_length(template_key) <= 40),
  title          text not null check (char_length(btrim(title)) between 1 and 160),
  description    text check (char_length(description) <= 500),
  category       text not null default 'custom' check (category in ('vet','home','records','daily','safety','custom')),
  sort_order     int not null default 0,
  completed_at   timestamptz,
  completed_by   uuid references public.profiles (id) on delete set null,
  hidden_at      timestamptz,
  note           text check (char_length(note) <= 1000),
  reminder_id    uuid references public.reminders (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (checklist_id, template_key)
);
create index checklist_items_checklist_idx on public.checklist_items (checklist_id, sort_order);
create trigger checklist_items_updated before update on public.checklist_items
  for each row execute function public.pp_set_updated_at();
create trigger checklist_items_audit after update of completed_at on public.checklist_items
  for each row execute function public.pp_audit_row_change('checklist_item');

-- ── Reminders from checklist items ──────────────────────────────────────────────────────────────
alter table public.reminders drop constraint reminders_source_type_check;
alter table public.reminders add constraint reminders_source_type_check
  check (source_type in ('medication_schedule', 'preventive_care', 'appointment', 'calendar_event',
                         'vaccination_due', 'refill', 'custom', 'care_task',
                         'insurance_renewal', 'assistance_followup', 'checklist_item'));

-- ── Share links can carry selected documents (passport) ─────────────────────────────────────────
alter table public.share_links add column document_ids uuid[] not null default '{}' check (cardinality(document_ids) <= 30);

-- ── Row-level security ──────────────────────────────────────────────────────────────────────────
alter table public.vet_visit_preps enable row level security;
alter table public.health_passports enable row level security;
alter table public.emergency_cards enable row level security;
alter table public.lost_pet_packs enable row level security;
alter table public.life_stage_checklists enable row level security;
alter table public.checklist_items enable row level security;
revoke all on public.vet_visit_preps, public.health_passports, public.emergency_cards,
              public.lost_pet_packs, public.life_stage_checklists, public.checklist_items from anon, authenticated;

-- Vet Visit Prep and the passport carry health details: reading needs "see health details",
-- writing needs "add and edit records".
grant select, insert, update, delete on public.vet_visit_preps, public.health_passports to authenticated;
create policy "vet_visit_preps: read" on public.vet_visit_preps for select to authenticated
  using (public.pp_has_pet_perm(pet_id, 'view_health'));
create policy "vet_visit_preps: add" on public.vet_visit_preps for insert to authenticated
  with check (public.pp_has_pet_perm(pet_id, 'edit_records') and public.pp_has_pet_perm(pet_id, 'view_health'));
create policy "vet_visit_preps: change" on public.vet_visit_preps for update to authenticated
  using (public.pp_has_pet_perm(pet_id, 'edit_records')) with check (public.pp_has_pet_perm(pet_id, 'edit_records'));
create policy "vet_visit_preps: delete" on public.vet_visit_preps for delete to authenticated
  using (public.pp_has_pet_perm(pet_id, 'edit_records'));
create policy "health_passports: read" on public.health_passports for select to authenticated
  using (public.pp_has_pet_perm(pet_id, 'view_health'));
create policy "health_passports: add" on public.health_passports for insert to authenticated
  with check (public.pp_has_pet_perm(pet_id, 'edit_records') and public.pp_has_pet_perm(pet_id, 'view_health'));
create policy "health_passports: change" on public.health_passports for update to authenticated
  using (public.pp_has_pet_perm(pet_id, 'edit_records')) with check (public.pp_has_pet_perm(pet_id, 'edit_records'));
create policy "health_passports: delete" on public.health_passports for delete to authenticated
  using (public.pp_has_pet_perm(pet_id, 'edit_records'));

-- The emergency card and lost-pet pack are for anyone caring for the pet (sitters included, inside
-- their window); changing them needs "add and edit records".
grant select, insert, update, delete on public.emergency_cards, public.lost_pet_packs to authenticated;
create policy "emergency_cards: read" on public.emergency_cards for select to authenticated
  using (public.pp_has_pet_perm(pet_id, 'view'));
create policy "emergency_cards: add" on public.emergency_cards for insert to authenticated
  with check (public.pp_has_pet_perm(pet_id, 'edit_records'));
create policy "emergency_cards: change" on public.emergency_cards for update to authenticated
  using (public.pp_has_pet_perm(pet_id, 'edit_records')) with check (public.pp_has_pet_perm(pet_id, 'edit_records'));
create policy "emergency_cards: delete" on public.emergency_cards for delete to authenticated
  using (public.pp_has_pet_perm(pet_id, 'edit_records'));
create policy "lost_pet_packs: read" on public.lost_pet_packs for select to authenticated
  using (public.pp_has_pet_perm(pet_id, 'view'));
create policy "lost_pet_packs: add" on public.lost_pet_packs for insert to authenticated
  with check (public.pp_has_pet_perm(pet_id, 'edit_records'));
create policy "lost_pet_packs: change" on public.lost_pet_packs for update to authenticated
  using (public.pp_has_pet_perm(pet_id, 'edit_records')) with check (public.pp_has_pet_perm(pet_id, 'edit_records'));
create policy "lost_pet_packs: delete" on public.lost_pet_packs for delete to authenticated
  using (public.pp_has_pet_perm(pet_id, 'edit_records'));

-- Checklists: anyone who sees the pet can read; "log care" can tick items; "edit records" can add,
-- hide or remove them (the service decides which columns each may change).
grant select, insert, delete on public.life_stage_checklists to authenticated;
grant select, insert, update, delete on public.checklist_items to authenticated;
create policy "life_stage_checklists: read" on public.life_stage_checklists for select to authenticated
  using (public.pp_has_pet_perm(pet_id, 'view'));
create policy "life_stage_checklists: add" on public.life_stage_checklists for insert to authenticated
  with check (public.pp_has_pet_perm(pet_id, 'edit_records'));
create policy "life_stage_checklists: delete" on public.life_stage_checklists for delete to authenticated
  using (public.pp_has_pet_perm(pet_id, 'edit_records'));
create policy "checklist_items: read" on public.checklist_items for select to authenticated
  using (exists (select 1 from public.life_stage_checklists c where c.id = checklist_id and public.pp_has_pet_perm(c.pet_id, 'view')));
create policy "checklist_items: add" on public.checklist_items for insert to authenticated
  with check (exists (select 1 from public.life_stage_checklists c
                       where c.id = checklist_id and c.household_id = checklist_items.household_id
                         and public.pp_has_pet_perm(c.pet_id, 'edit_records')));
create policy "checklist_items: change" on public.checklist_items for update to authenticated
  using (exists (select 1 from public.life_stage_checklists c where c.id = checklist_id
                  and (public.pp_has_pet_perm(c.pet_id, 'edit_records') or public.pp_has_pet_perm(c.pet_id, 'complete_tasks'))))
  with check (exists (select 1 from public.life_stage_checklists c where c.id = checklist_id
                  and (public.pp_has_pet_perm(c.pet_id, 'edit_records') or public.pp_has_pet_perm(c.pet_id, 'complete_tasks'))));
create policy "checklist_items: delete" on public.checklist_items for delete to authenticated
  using (exists (select 1 from public.life_stage_checklists c where c.id = checklist_id and public.pp_has_pet_perm(c.pet_id, 'edit_records')));

-- Someone who may only tick items ("log care") can change completion and their note, nothing else;
-- an item never moves to another checklist or household.
create or replace function public.pp_guard_checklist_item()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pet uuid;
begin
  if new.checklist_id <> old.checklist_id or new.household_id <> old.household_id then
    raise exception 'A checklist item cannot move to another checklist' using errcode = '42501';
  end if;
  select pet_id into v_pet from public.life_stage_checklists where id = new.checklist_id;
  if (select auth.uid()) is not null and not public.pp_has_pet_perm(v_pet, 'edit_records') and (
       new.title is distinct from old.title or new.description is distinct from old.description
       or new.category is distinct from old.category or new.sort_order is distinct from old.sort_order
       or new.hidden_at is distinct from old.hidden_at or new.reminder_id is distinct from old.reminder_id
       or new.template_key is distinct from old.template_key) then
    raise exception 'You can tick items off, but changing them needs "add and edit records"' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger checklist_items_guard before update on public.checklist_items
  for each row execute function public.pp_guard_checklist_item();
