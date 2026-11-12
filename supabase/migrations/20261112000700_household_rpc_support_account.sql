-- PawPilot · Migration 0007 · Household creation, support requests, account deletion, admins
-- Plain English: the safe "front doors" for creating a household and for deleting an account.

-- ── create_household(): the only way to create a household ──────────────────
create or replace function public.create_household(p_name text, p_timezone text default 'America/New_York')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_household uuid;
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED' using errcode = '42501';
  end if;
  if not exists (select 1 from auth.users where id = v_uid and email_confirmed_at is not null) then
    raise exception 'EMAIL_NOT_VERIFIED' using errcode = '42501';
  end if;
  if exists (select 1 from public.profiles where id = v_uid and deactivated_at is not null) then
    raise exception 'ACCOUNT_DEACTIVATED' using errcode = '42501';
  end if;
  -- One owned household per account keeps plans fair (a household carries the subscription).
  if exists (select 1 from public.household_members
             where user_id = v_uid and role = 'owner' and status = 'active') then
    raise exception 'ALREADY_OWNS_HOUSEHOLD' using errcode = '23505';
  end if;
  if p_name is null or char_length(btrim(p_name)) not between 1 and 80 then
    raise exception 'INVALID_NAME' using errcode = '22023';
  end if;
  if not public.pp_is_valid_timezone(p_timezone) then
    raise exception 'INVALID_TIMEZONE' using errcode = '22023';
  end if;

  insert into public.households (name, owner_id, timezone)
  values (btrim(p_name), v_uid, p_timezone)
  returning id into v_household;

  insert into public.household_members (household_id, user_id, role, permissions_template)
  values (v_household, v_uid, 'owner', 'owner');

  insert into public.subscriptions (household_id, purchaser_user_id, plan_code, status)
  values (v_household, v_uid, 'free', 'active');

  perform public.pp_audit(v_household, 'household.created', 'household', v_household, null, '{}'::jsonb);
  return v_household;
end;
$$;

revoke all on function public.create_household(text, text) from public, anon, authenticated;
grant execute on function public.create_household(text, text) to authenticated;

-- ── Support requests (contact, bug report, feedback) ────────────────────────
create table public.support_requests (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid references public.profiles (id) on delete set null,
  email            extensions.citext not null,
  type             public.pp_support_type not null,
  subject          text not null check (char_length(subject) between 3 and 150),
  message          text not null check (char_length(message) between 10 and 5000),
  app_platform     text not null default 'web' check (app_platform in ('web', 'ios', 'android')),
  app_version      text check (char_length(app_version) <= 40),
  attachment_path  text,
  status           text not null default 'open' check (status in ('open', 'in_progress', 'resolved', 'closed')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index support_requests_user_idx on public.support_requests (user_id, created_at desc);
create trigger support_requests_set_updated_at before update on public.support_requests
  for each row execute function public.pp_set_updated_at();

alter table public.support_requests enable row level security;
revoke all on public.support_requests from anon, authenticated;
grant select on public.support_requests to authenticated;
create policy "support: users read their own requests"
  on public.support_requests for select to authenticated
  using (user_id = (select auth.uid()));
-- Inserts go through the API (validated, rate-limited, honeypot) using the server key.

-- ── Account deletion requests (7-day cancellable grace period) ──────────────
create table public.account_deletion_requests (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null references public.profiles (id) on delete cascade,
  requested_at         timestamptz not null default now(),
  scheduled_purge_at   timestamptz not null default (now() + interval '7 days'),
  cancelled_at         timestamptz,
  completed_at         timestamptz,
  household_actions    jsonb not null default '[]'::jsonb,
  created_at           timestamptz not null default now()
);
create unique index account_deletion_one_open_idx
  on public.account_deletion_requests (user_id) where cancelled_at is null and completed_at is null;

alter table public.account_deletion_requests enable row level security;
revoke all on public.account_deletion_requests from anon, authenticated;
grant select on public.account_deletion_requests to authenticated;
create policy "deletion: users read their own"
  on public.account_deletion_requests for select to authenticated
  using (user_id = (select auth.uid()));

-- ── Internal admins (assistance directory, checklist templates — later phases) ──
create table public.app_admins (
  user_id     uuid primary key references public.profiles (id) on delete cascade,
  role        text not null check (role in ('directory_editor', 'support', 'superadmin')),
  created_at  timestamptz not null default now()
);
alter table public.app_admins enable row level security;
revoke all on public.app_admins from anon, authenticated;
grant select on public.app_admins to authenticated;
create policy "admins: read own admin row"
  on public.app_admins for select to authenticated
  using (user_id = (select auth.uid()));

-- ── Purge a user's data (called by the server's daily job after the grace period) ──
-- Deletes households the user OWNS (and everything in them), then the auth user, which
-- cascades to the profile. Authorship elsewhere becomes NULL ("Deleted user").
-- Storage objects under household/{id}/ are removed by the job before calling this.
create or replace function public.pp_purge_user(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_households uuid[];
begin
  select coalesce(array_agg(id), '{}') into v_households
  from public.households where owner_id = p_user_id;

  delete from public.households where owner_id = p_user_id;

  update public.audit_logs set actor_label = 'Deleted user' where actor_id = p_user_id;
  update public.account_deletion_requests set completed_at = now()
   where user_id = p_user_id and completed_at is null and cancelled_at is null;

  delete from auth.users where id = p_user_id;

  return jsonb_build_object('deleted_households', to_jsonb(v_households));
end;
$$;

revoke all on function public.pp_purge_user(uuid) from public, anon, authenticated;
grant execute on function public.pp_purge_user(uuid) to service_role;
