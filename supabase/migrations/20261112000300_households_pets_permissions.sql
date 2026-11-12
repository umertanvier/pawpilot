-- PawPilot · Migration 0003 · Households, members, pets, per-pet permissions, sitter windows
-- Plain English: a household is the private "walled garden". People join it with a role,
-- get permissions per pet, and pet sitters only get access during a set time window.

-- ── Households ──────────────────────────────────────────────────────────────
create table public.households (
  id                      uuid primary key default gen_random_uuid(),
  name                    text not null check (char_length(btrim(name)) between 1 and 80),
  owner_id                uuid not null references public.profiles (id) on delete restrict,
  timezone                text not null default 'America/New_York' check (public.pp_is_valid_timezone(timezone)),
  deletion_scheduled_at   timestamptz,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);
create index households_owner_id_idx on public.households (owner_id);
create trigger households_set_updated_at before update on public.households
  for each row execute function public.pp_set_updated_at();

-- ── Household members ───────────────────────────────────────────────────────
create table public.household_members (
  id                    uuid primary key default gen_random_uuid(),
  household_id          uuid not null references public.households (id) on delete cascade,
  user_id               uuid not null references public.profiles (id) on delete cascade,
  role                  public.pp_household_role not null,
  status                public.pp_member_status not null default 'active',
  permissions_template  text,
  invited_by            uuid references public.profiles (id) on delete set null,
  joined_at             timestamptz not null default now(),
  removed_at            timestamptz,
  removed_by            uuid references public.profiles (id) on delete set null,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (household_id, user_id),
  check ((status = 'removed') = (removed_at is not null))
);
-- Exactly one active owner per household.
create unique index household_members_one_owner_idx
  on public.household_members (household_id) where role = 'owner' and status = 'active';
create index household_members_user_idx on public.household_members (user_id, status);
create index household_members_household_idx on public.household_members (household_id, status);
create trigger household_members_set_updated_at before update on public.household_members
  for each row execute function public.pp_set_updated_at();

-- ── Pets (core profile; more fields & contacts arrive in Phase 2) ──────────
create table public.pets (
  id                         uuid primary key default gen_random_uuid(),
  household_id               uuid not null references public.households (id) on delete cascade,
  name                       text not null check (char_length(btrim(name)) between 1 and 60),
  species                    public.pp_species not null,
  breed                      text check (char_length(breed) <= 80),
  date_of_birth              date check (date_of_birth <= current_date),
  estimated_birth_month      date,
  age_is_estimated           boolean not null default false,
  sex                        public.pp_sex not null default 'unknown',
  neuter_status              public.pp_neuter_status not null default 'unknown',
  color                      text check (char_length(color) <= 80),
  identifying_features       text check (char_length(identifying_features) <= 1000),
  microchip_number           text check (char_length(microchip_number) <= 32),
  adoption_date              date,
  photo_path                 text check (char_length(photo_path) <= 300),
  allergies                  text[] not null default '{}',
  sensitivities              text[] not null default '{}',
  medical_conditions         text[] not null default '{}',
  special_care_notes         text check (char_length(special_care_notes) <= 4000),
  insurance_provider         text check (char_length(insurance_provider) <= 120),
  insurance_policy_summary   text check (char_length(insurance_policy_summary) <= 1000),
  custom_notes               text check (char_length(custom_notes) <= 4000),
  archived_at                timestamptz,
  created_by                 uuid references public.profiles (id) on delete set null,
  updated_by                 uuid references public.profiles (id) on delete set null,
  created_at                 timestamptz not null default now(),
  updated_at                 timestamptz not null default now(),
  check (not (date_of_birth is not null and age_is_estimated))
);
create index pets_household_active_idx on public.pets (household_id) where archived_at is null;
create index pets_household_idx on public.pets (household_id);
create trigger pets_set_updated_at before update on public.pets
  for each row execute function public.pp_set_updated_at();

-- ── Per-pet permissions for non-owner members ───────────────────────────────
create table public.pet_permissions (
  id                    uuid primary key default gen_random_uuid(),
  household_id          uuid not null references public.households (id) on delete cascade,
  pet_id                uuid not null references public.pets (id) on delete cascade,
  member_id             uuid not null references public.household_members (id) on delete cascade,
  can_view              boolean not null default true,
  can_view_health       boolean not null default false,
  can_view_documents    boolean not null default false,
  can_manage_documents  boolean not null default false,
  can_edit_records      boolean not null default false,
  can_complete_tasks    boolean not null default true,
  can_view_expenses     boolean not null default false,
  can_manage_expenses   boolean not null default false,
  can_view_insurance    boolean not null default false,
  can_manage_sharing    boolean not null default false,
  can_invite            boolean not null default false,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (pet_id, member_id),
  check (not can_manage_documents or can_view_documents),
  check (not can_manage_expenses or can_view_expenses)
);
create index pet_permissions_member_idx on public.pet_permissions (member_id);
create index pet_permissions_household_idx on public.pet_permissions (household_id);
create trigger pet_permissions_set_updated_at before update on public.pet_permissions
  for each row execute function public.pp_set_updated_at();

-- ── Sitter access windows ───────────────────────────────────────────────────
create table public.sitter_access (
  id                     uuid primary key default gen_random_uuid(),
  household_id           uuid not null references public.households (id) on delete cascade,
  member_id              uuid not null references public.household_members (id) on delete cascade,
  starts_at              timestamptz not null,
  expires_at             timestamptz not null,
  visible_sections       jsonb not null default '{}'::jsonb,
  revoked_at             timestamptz,
  revoked_by             uuid references public.profiles (id) on delete set null,
  expired_processed_at   timestamptz,
  created_by             uuid references public.profiles (id) on delete set null,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  check (expires_at > starts_at),
  check (expires_at <= starts_at + interval '90 days')
);
create index sitter_access_member_idx on public.sitter_access (member_id);
create index sitter_access_open_idx on public.sitter_access (expires_at) where revoked_at is null;
create trigger sitter_access_set_updated_at before update on public.sitter_access
  for each row execute function public.pp_set_updated_at();

-- ── Integrity triggers: child rows must belong to the same household ────────
create or replace function public.pp_enforce_same_household()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'pet_permissions' then
    if not exists (select 1 from public.pets where id = new.pet_id and household_id = new.household_id) then
      raise exception 'Pet does not belong to this household' using errcode = '23514';
    end if;
    if not exists (select 1 from public.household_members
                   where id = new.member_id and household_id = new.household_id and role <> 'owner') then
      raise exception 'Member does not belong to this household (or is the owner)' using errcode = '23514';
    end if;
  elsif tg_table_name = 'sitter_access' then
    if not exists (select 1 from public.household_members
                   where id = new.member_id and household_id = new.household_id and role = 'sitter') then
      raise exception 'Sitter access must reference a sitter in this household' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

create trigger pet_permissions_same_household before insert or update on public.pet_permissions
  for each row execute function public.pp_enforce_same_household();
create trigger sitter_access_same_household before insert or update on public.sitter_access
  for each row execute function public.pp_enforce_same_household();

-- Pets can never be moved between households.
create or replace function public.pp_prevent_household_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.household_id is distinct from old.household_id then
    raise exception 'household_id cannot be changed' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger pets_no_household_change before update on public.pets
  for each row execute function public.pp_prevent_household_change();
create trigger members_no_household_change before update on public.household_members
  for each row execute function public.pp_prevent_household_change();
