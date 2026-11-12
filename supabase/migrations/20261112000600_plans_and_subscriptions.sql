-- PawPilot · Migration 0006 · Plan definitions, subscriptions, entitlements, plan-limit helpers
-- Plain English: the rules for Free / Plus / Family live in one table. The app asks the
-- database "what plan is this household on, and what is its limit?" — the phone or browser
-- is never trusted for this.
--
-- The seed below MUST match packages/shared/src/plans.ts (a unit test checks this).

create table public.plan_definitions (
  code                          public.pp_plan_code primary key,
  name                          text not null,
  proposed_monthly_price_cents  integer not null default 0 check (proposed_monthly_price_cents >= 0),
  limits                        jsonb not null check (jsonb_typeof(limits) = 'object'),
  features                      jsonb not null check (jsonb_typeof(features) = 'object'),
  store_product_ids             jsonb not null default '{}'::jsonb,
  active                        boolean not null default true,
  updated_at                    timestamptz not null default now()
);
create trigger plan_definitions_set_updated_at before update on public.plan_definitions
  for each row execute function public.pp_set_updated_at();

insert into public.plan_definitions (code, name, proposed_monthly_price_cents, limits, features) values
('free', 'Free', 0,
 '{"maxPets":1,"maxMembers":1,"storageBytes":262144000,"aiExtractionsPerMonth":3,"aiMessagesPerMonth":10,"maxFileMb":20,"maxPagesPerDocument":30}',
 '{"advancedReminders":false,"expenses":false,"vetVisitPrep":false,"downloadableReports":false,"sitterMode":false,"insurance":false,"claimPack":false,"caregiverCoordination":false,"vetBillRescue":false,"assistanceFinder":true,"naturalLanguageSearch":false,"emergencyCard":true}'),
('plus', 'Plus', 250,
 '{"maxPets":3,"maxMembers":2,"storageBytes":2147483648,"aiExtractionsPerMonth":30,"aiMessagesPerMonth":150,"maxFileMb":20,"maxPagesPerDocument":30}',
 '{"advancedReminders":true,"expenses":true,"vetVisitPrep":true,"downloadableReports":true,"sitterMode":false,"insurance":false,"claimPack":false,"caregiverCoordination":false,"vetBillRescue":true,"assistanceFinder":true,"naturalLanguageSearch":true,"emergencyCard":true}'),
('family', 'Family', 599,
 '{"maxPets":10,"maxMembers":8,"storageBytes":10737418240,"aiExtractionsPerMonth":100,"aiMessagesPerMonth":500,"maxFileMb":20,"maxPagesPerDocument":30}',
 '{"advancedReminders":true,"expenses":true,"vetVisitPrep":true,"downloadableReports":true,"sitterMode":true,"insurance":true,"claimPack":true,"caregiverCoordination":true,"vetBillRescue":true,"assistanceFinder":true,"naturalLanguageSearch":true,"emergencyCard":true}');

-- ── Subscriptions (one per household; written only by server/webhooks) ──────
create table public.subscriptions (
  id                       uuid primary key default gen_random_uuid(),
  household_id             uuid not null unique references public.households (id) on delete cascade,
  purchaser_user_id        uuid references public.profiles (id) on delete set null,
  plan_code                public.pp_plan_code not null default 'free',
  status                   public.pp_sub_status not null default 'active',
  store                    public.pp_store,
  store_product_id         text,
  billing_period           text check (billing_period in ('monthly', 'annual')),
  revenuecat_app_user_id   text,
  original_transaction_id  text,
  current_period_start     timestamptz,
  current_period_end       timestamptz,
  trial_ends_at            timestamptz,
  grace_period_ends_at     timestamptz,
  cancel_at_period_end     boolean not null default false,
  last_webhook_event_id    text,
  last_synced_at           timestamptz,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);
create trigger subscriptions_set_updated_at before update on public.subscriptions
  for each row execute function public.pp_set_updated_at();

create table public.subscription_entitlements (
  id               uuid primary key default gen_random_uuid(),
  household_id     uuid not null references public.households (id) on delete cascade,
  subscription_id  uuid not null references public.subscriptions (id) on delete cascade,
  entitlement      text not null,
  active           boolean not null default false,
  expires_at       timestamptz,
  source_event_id  text,
  updated_at       timestamptz not null default now(),
  unique (subscription_id, entitlement)
);
create index subscription_entitlements_household_idx on public.subscription_entitlements (household_id);

create table public.billing_events (
  id            uuid primary key default gen_random_uuid(),
  provider      text not null check (provider in ('revenuecat', 'paddle', 'stripe')),
  event_id      text not null,
  event_type    text not null,
  payload       jsonb not null default '{}'::jsonb,
  processed_at  timestamptz,
  error         text,
  created_at    timestamptz not null default now(),
  unique (provider, event_id)
);

-- ── Plan helpers ────────────────────────────────────────────────────────────
-- Effective plan: a paid plan only while its status is live and the period has not ended.
create or replace function public.pp_household_plan(p_household_id uuid)
returns public.pp_plan_code
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select s.plan_code
    from public.subscriptions s
    where s.household_id = p_household_id
      and s.status in ('active', 'trialing', 'in_grace_period', 'in_billing_retry', 'cancelled_active')
      and (s.current_period_end is null
           or s.current_period_end > now()
           or (s.status = 'in_grace_period' and s.grace_period_ends_at > now()))
  ), 'free'::public.pp_plan_code);
$$;

create or replace function public.pp_plan_limit(p_household_id uuid, p_key text)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select (pd.limits ->> p_key)::bigint
  from public.plan_definitions pd
  where pd.code = public.pp_household_plan(p_household_id);
$$;

create or replace function public.pp_plan_feature(p_household_id uuid, p_key text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((pd.features ->> p_key)::boolean, false)
  from public.plan_definitions pd
  where pd.code = public.pp_household_plan(p_household_id);
$$;

revoke all on function public.pp_household_plan(uuid) from public, anon, authenticated;
revoke all on function public.pp_plan_limit(uuid, text) from public, anon, authenticated;
revoke all on function public.pp_plan_feature(uuid, text) from public, anon, authenticated;
grant execute on function public.pp_household_plan(uuid) to authenticated, service_role;
grant execute on function public.pp_plan_limit(uuid, text) to authenticated, service_role;
grant execute on function public.pp_plan_feature(uuid, text) to authenticated, service_role;

-- ── Pet limit enforced in the database (frontend state can't bypass it) ─────
create or replace function public.pp_enforce_pet_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit bigint;
  v_count bigint;
begin
  if tg_op = 'UPDATE' and not (old.archived_at is not null and new.archived_at is null) then
    return new;  -- only un-archiving counts as "adding" a pet back
  end if;
  v_limit := public.pp_plan_limit(new.household_id, 'maxPets');
  select count(*) into v_count from public.pets
   where household_id = new.household_id and archived_at is null and id <> new.id;
  if v_count >= v_limit then
    raise exception 'PLAN_LIMIT:maxPets' using errcode = 'P0001',
      hint = 'Your plan allows ' || v_limit || ' active pet(s).';
  end if;
  return new;
end;
$$;

create trigger pets_enforce_limit before insert or update of archived_at on public.pets
  for each row execute function public.pp_enforce_pet_limit();

-- ── Security ────────────────────────────────────────────────────────────────
alter table public.plan_definitions enable row level security;
alter table public.subscriptions enable row level security;
alter table public.subscription_entitlements enable row level security;
alter table public.billing_events enable row level security;

revoke all on public.plan_definitions, public.subscriptions, public.subscription_entitlements,
              public.billing_events from anon, authenticated;
grant select on public.plan_definitions to anon, authenticated;
grant select on public.subscriptions, public.subscription_entitlements to authenticated;

create policy "plans: anyone can read active plans"
  on public.plan_definitions for select to anon, authenticated
  using (active);

create policy "subscriptions: household members read"
  on public.subscriptions for select to authenticated
  using (public.pp_is_household_member(household_id));

create policy "entitlements: household members read"
  on public.subscription_entitlements for select to authenticated
  using (public.pp_is_household_member(household_id));
-- billing_events: no client access at all (server/webhooks only).
