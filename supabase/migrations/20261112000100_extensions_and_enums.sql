-- PawPilot · Migration 0001 · Extensions, shared enums and utility functions
-- Plain English: turns on database add-ons we need and defines fixed lists of allowed values.

create schema if not exists extensions;
create extension if not exists citext with schema extensions;
create extension if not exists pg_trgm with schema extensions;
create extension if not exists pgcrypto with schema extensions;

-- ── Enums used from Phase 1 onward (later phases add their own) ─────────────
create type public.pp_household_role as enum ('owner', 'family', 'caregiver', 'sitter');
create type public.pp_member_status as enum ('active', 'removed');
create type public.pp_species as enum ('dog', 'cat');
create type public.pp_sex as enum ('male', 'female', 'unknown');
create type public.pp_neuter_status as enum ('spayed', 'neutered', 'intact', 'unknown');
create type public.pp_weight_unit as enum ('lb', 'kg');
create type public.pp_provenance as enum ('owner_entered', 'document_confirmed', 'ai_unconfirmed', 'system');
create type public.pp_plan_code as enum ('free', 'plus', 'family');
create type public.pp_sub_status as enum (
  'active', 'trialing', 'in_grace_period', 'in_billing_retry', 'cancelled_active',
  'expired', 'paused', 'refunded'
);
create type public.pp_store as enum ('app_store', 'play_store', 'web_paddle', 'web_stripe', 'promotional');
create type public.pp_support_type as enum ('contact', 'bug_report', 'feedback', 'account_deletion_help', 'billing');

-- ── Utility: keep updated_at current on every update ────────────────────────
create or replace function public.pp_set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ── Utility: validate IANA time zone names ──────────────────────────────────
create or replace function public.pp_is_valid_timezone(tz text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select tz is not null and exists (select 1 from pg_catalog.pg_timezone_names where name = tz);
$$;
