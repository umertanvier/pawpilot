-- Phase 6 — enums used by Pet Wallet, insurance and Vet Bill Rescue.
-- Kept in their own migration: a value added to an enum can't be used in the same transaction
-- (Supabase applies each migration file in one transaction).

-- Insurance renewals and assistance-application follow-ups.
alter type public.pp_notification_category add value if not exists 'money';

create type public.pp_expense_kind as enum ('actual', 'estimated');

create type public.pp_claim_status as enum (
  'draft', 'submitted', 'in_review', 'approved', 'partially_approved', 'denied', 'paid', 'closed'
);

create type public.pp_application_status as enum (
  'saved', 'preparing', 'submitted', 'awaiting_decision', 'approved', 'denied', 'withdrawn', 'closed'
);
