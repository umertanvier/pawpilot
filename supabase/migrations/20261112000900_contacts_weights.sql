-- PawPilot · Migration 0009 · Phase 2: vet & other contacts, pet ↔ vet links, weight history
-- Plain English: a household address book (vets, emergency vets, pharmacies, people to call),
-- each pet's primary and emergency vet, and a dated list of weights so trends can be shown.

create table public.contacts (
  id                 uuid primary key default gen_random_uuid(),
  household_id       uuid not null references public.households (id) on delete cascade,
  kind               text not null check (kind in ('vet_clinic', 'emergency_vet', 'pharmacy', 'groomer', 'insurer', 'emergency_person', 'other')),
  name               text not null check (char_length(btrim(name)) between 1 and 120),
  organization       text check (char_length(organization) <= 120),
  phone              text check (phone ~ '^\+?[0-9 ()./-]{7,25}$'),
  after_hours_phone  text check (after_hours_phone ~ '^\+?[0-9 ()./-]{7,25}$'),
  email              extensions.citext check (char_length(email) <= 254),
  website            text check (website ~* '^https?://' and char_length(website) <= 300),
  address            text check (char_length(address) <= 300),
  notes              text check (char_length(notes) <= 2000),
  created_by         uuid references public.profiles (id) on delete set null,
  updated_by         uuid references public.profiles (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index contacts_household_kind_idx on public.contacts (household_id, kind);
create trigger contacts_set_updated_at before update on public.contacts
  for each row execute function public.pp_set_updated_at();
create trigger contacts_stamp_author before insert or update on public.contacts
  for each row execute function public.pp_stamp_author();
create trigger contacts_no_household_change before update on public.contacts
  for each row execute function public.pp_prevent_household_change();
create trigger contacts_audit after insert or update or delete on public.contacts
  for each row execute function public.pp_audit_row_change('contact');

-- Pets link to their vets.
alter table public.pets
  add column primary_vet_id uuid references public.contacts (id) on delete set null,
  add column emergency_vet_id uuid references public.contacts (id) on delete set null;
grant update (primary_vet_id, emergency_vet_id) on public.pets to authenticated;

-- A pet can only point at contacts from its own household.
create or replace function public.pp_enforce_pet_contacts()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.primary_vet_id is not null and not exists (
       select 1 from public.contacts where id = new.primary_vet_id and household_id = new.household_id) then
    raise exception 'Contact does not belong to this household' using errcode = '23514';
  end if;
  if new.emergency_vet_id is not null and not exists (
       select 1 from public.contacts where id = new.emergency_vet_id and household_id = new.household_id) then
    raise exception 'Contact does not belong to this household' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger pets_contacts_same_household before insert or update of primary_vet_id, emergency_vet_id on public.pets
  for each row execute function public.pp_enforce_pet_contacts();

-- ── Weight history ──────────────────────────────────────────────────────────
create table public.weight_measurements (
  id                  uuid primary key default gen_random_uuid(),
  household_id        uuid not null references public.households (id) on delete cascade,
  pet_id              uuid not null references public.pets (id) on delete cascade,
  measured_on         date not null check (measured_on <= current_date + 1),
  weight              numeric(6, 2) not null check (weight > 0 and weight < 400),
  unit                public.pp_weight_unit not null,
  provenance          public.pp_provenance not null default 'owner_entered',
  source_document_id  uuid,
  notes               text check (char_length(notes) <= 500),
  created_by          uuid references public.profiles (id) on delete set null,
  updated_by          uuid references public.profiles (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index weight_measurements_pet_idx on public.weight_measurements (pet_id, measured_on desc);
create trigger weight_set_updated_at before update on public.weight_measurements
  for each row execute function public.pp_set_updated_at();
create trigger weight_stamp_author before insert or update on public.weight_measurements
  for each row execute function public.pp_stamp_author();
create trigger weight_no_household_change before update on public.weight_measurements
  for each row execute function public.pp_prevent_household_change();
create trigger weight_audit after insert or update or delete on public.weight_measurements
  for each row execute function public.pp_audit_row_change('weight');

-- Weight rows must belong to their pet's household.
create or replace function public.pp_enforce_pet_household()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.pets where id = new.pet_id and household_id = new.household_id) then
    raise exception 'Pet does not belong to this household' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger weight_pet_household before insert or update on public.weight_measurements
  for each row execute function public.pp_enforce_pet_household();

-- ── Security ────────────────────────────────────────────────────────────────
alter table public.contacts enable row level security;
alter table public.weight_measurements enable row level security;
revoke all on public.contacts, public.weight_measurements from anon, authenticated;

grant select, insert, delete on public.contacts to authenticated;
grant update (kind, name, organization, phone, after_hours_phone, email, website, address, notes, updated_by)
  on public.contacts to authenticated;

-- Everyone in the household (including a sitter during their window) can read the address book —
-- sitters need vet numbers. Only owners and family members change it.
create policy "contacts: household members read"
  on public.contacts for select to authenticated
  using (public.pp_is_household_member(household_id));
create policy "contacts: owner or family adds"
  on public.contacts for insert to authenticated
  with check (public.pp_household_role(household_id) in ('owner', 'family'));
create policy "contacts: owner or family edits"
  on public.contacts for update to authenticated
  using (public.pp_household_role(household_id) in ('owner', 'family'))
  with check (public.pp_household_role(household_id) in ('owner', 'family'));
create policy "contacts: owner or family deletes"
  on public.contacts for delete to authenticated
  using (public.pp_household_role(household_id) in ('owner', 'family'));

grant select, insert, delete on public.weight_measurements to authenticated;
grant update (measured_on, weight, unit, notes, updated_by) on public.weight_measurements to authenticated;

create policy "weights: read with health permission"
  on public.weight_measurements for select to authenticated
  using (public.pp_has_pet_perm(pet_id, 'view_health'));
create policy "weights: add with edit permission"
  on public.weight_measurements for insert to authenticated
  with check (public.pp_has_pet_perm(pet_id, 'edit_records'));
create policy "weights: edit with edit permission"
  on public.weight_measurements for update to authenticated
  using (public.pp_has_pet_perm(pet_id, 'edit_records'))
  with check (public.pp_has_pet_perm(pet_id, 'edit_records'));
create policy "weights: delete with edit permission"
  on public.weight_measurements for delete to authenticated
  using (public.pp_has_pet_perm(pet_id, 'edit_records'));

-- Onboarding: mark "add your first pet" done automatically.
create or replace function public.pp_onboarding_pet_added()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.created_by is not null then
    update public.profiles
       set onboarding_state = onboarding_state || '{"add_pet":"done"}'::jsonb
     where id = new.created_by and not (onboarding_state ? 'add_pet');
  end if;
  return new;
end;
$$;
create trigger pets_onboarding after insert on public.pets
  for each row execute function public.pp_onboarding_pet_added();
