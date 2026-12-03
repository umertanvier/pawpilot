-- Phase 8 — subscriptions. Purchases happen in the App Store, Google Play or on the website
-- (Paddle), all through RevenueCat. RevenueCat tells the server about every change (webhook); the
-- server keeps public.subscriptions in step. Nothing here is writable by signed-in users.

-- ── What the server remembers about a subscription ─────────────────────────────────────────────
alter table public.subscriptions
  add column management_url        text check (management_url is null or management_url ~ '^https://'),
  add column billing_issue_at      timestamptz,
  add column environment           text check (environment in ('production', 'sandbox')),
  add column entitlement_ids       text[] not null default '{}';

-- Proposed prices (decision D-007, assumed in Phase 8; the stores' prices are what people pay).
update public.plan_definitions set proposed_monthly_price_cents = 299 where code = 'plus';
update public.plan_definitions set proposed_monthly_price_cents = 599 where code = 'family';

-- ── Read-only after a downgrade ────────────────────────────────────────────────────────────────
-- Inserts were already gated (Phase 6/7). From Phase 8, a person can't *change* data of a feature
-- their plan no longer includes: it stays visible, exportable and deletable. Changes made by the
-- database itself (e.g. a deleted document clearing a link) and by server jobs are not blocked.
create or replace function public.pp_gate_feature_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if pg_trigger_depth() > 1 or (select auth.uid()) is null then
    return new;
  end if;
  if not public.pp_plan_feature(new.household_id, tg_argv[0]) then
    raise exception 'PLAN_LIMIT:%', tg_argv[0] using errcode = 'P0001',
      hint = 'Your plan no longer includes this, so it’s read-only. You can still view, export or delete it, or upgrade to change it.';
  end if;
  return new;
end;
$$;

create trigger vet_estimates_gate_update before update on public.vet_estimates
  for each row execute function public.pp_gate_feature_update('vetBillRescue');
create trigger vet_cost_cases_gate_update before update on public.vet_cost_cases
  for each row execute function public.pp_gate_feature_update('vetBillRescue');
create trigger expenses_gate_update before update on public.expenses
  for each row execute function public.pp_gate_feature_update('expenses');
create trigger cost_forecasts_gate_update before update on public.cost_forecasts
  for each row execute function public.pp_gate_feature_update('expenses');
create trigger insurance_policies_gate_update before update on public.insurance_policies
  for each row execute function public.pp_gate_feature_update('insurance');
create trigger insurance_claims_gate_update before update on public.insurance_claims
  for each row execute function public.pp_gate_feature_update('claimPack');
create trigger vet_visit_preps_gate_update before update on public.vet_visit_preps
  for each row execute function public.pp_gate_feature_update('vetVisitPrep');
