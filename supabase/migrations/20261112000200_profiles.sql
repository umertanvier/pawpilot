-- PawPilot · Migration 0002 · User profiles
-- Plain English: one profile per login. Created automatically when someone signs up.

create table public.profiles (
  id                uuid primary key references auth.users (id) on delete cascade,
  email             extensions.citext not null unique,
  full_name         text not null default '' check (char_length(full_name) <= 120),
  display_name      text check (char_length(display_name) <= 60),
  phone             text check (phone ~ '^\+?[0-9 ()-]{7,20}$'),
  avatar_path       text check (char_length(avatar_path) <= 300),
  timezone          text not null default 'America/New_York' check (public.pp_is_valid_timezone(timezone)),
  weight_unit       public.pp_weight_unit not null default 'lb',
  date_format       text not null default 'MM/DD/YYYY' check (date_format in ('MM/DD/YYYY', 'DD/MM/YYYY', 'YYYY-MM-DD')),
  zip_code          text check (zip_code ~ '^\d{5}$'),
  onboarding_state  jsonb not null default '{}'::jsonb check (jsonb_typeof(onboarding_state) = 'object'),
  privacy_prefs     jsonb not null default '{}'::jsonb check (jsonb_typeof(privacy_prefs) = 'object'),
  last_reauth_at    timestamptz,
  deactivated_at    timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

comment on table public.profiles is 'One row per auth user. Email mirrors auth.users and is not user-editable here.';

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.pp_set_updated_at();

-- Create a profile whenever a new auth user is created.
create or replace function public.pp_handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tz text := new.raw_user_meta_data ->> 'timezone';
begin
  insert into public.profiles (id, email, full_name, timezone)
  values (
    new.id,
    coalesce(new.email, new.id::text || '@no-email.invalid'),
    left(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', ''), 120),
    case when public.pp_is_valid_timezone(v_tz) then v_tz else 'America/New_York' end
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.pp_handle_new_user();

-- Keep profile email in sync when the user confirms an email change.
create or replace function public.pp_sync_user_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is distinct from old.email and new.email is not null then
    update public.profiles set email = new.email where id = new.id;
  end if;
  return new;
end;
$$;

create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row execute function public.pp_sync_user_email();

-- ── Security ────────────────────────────────────────────────────────────────
alter table public.profiles enable row level security;

revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
-- Users may only change these columns. Email, re-auth time and deactivation are server-managed.
grant update (full_name, display_name, phone, avatar_path, timezone, weight_unit, date_format,
              zip_code, onboarding_state, privacy_prefs) on public.profiles to authenticated;

create policy "profiles: read own"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()));

create policy "profiles: update own"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));
