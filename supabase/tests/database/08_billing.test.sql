-- Phase 8 security tests: subscriptions and billing events can't be changed or read by users;
-- after a downgrade, Plus data is read-only (view and delete yes, change no), while changes made
-- by the database itself (a deleted document clearing its link) still go through.
begin;
\ir ../helpers.psql
select plan(14);

create temporary table ids (k text primary key, v uuid) on commit drop;
grant all on ids to anon, authenticated;
insert into ids values ('alice', tests.create_user('alice8@example.com')), ('bob', tests.create_user('bob8@example.com'));
select tests.login_as((select v from ids where k='alice'));
insert into ids select 'h1', public.create_household('Alice Home', 'America/New_York');
insert into public.pets (household_id, name, species) values ((select v from ids where k='h1'), 'Rex', 'dog');
select tests.logout();
insert into ids select 'rex', id from public.pets where name = 'Rex' and household_id = (select v from ids where k='h1');
update public.subscriptions set plan_code = 'plus', status = 'active', current_period_end = now() + interval '30 days'
 where household_id = (select v from ids where k='h1');
insert into public.pet_documents (household_id, pet_id, title, original_filename, mime_type, size_bytes, storage_path, sha256)
values ((select v from ids where k='h1'), (select v from ids where k='rex'), 'Receipt', 'r.pdf', 'application/pdf', 10, 'h1/r8.pdf', repeat('c', 64));
insert into ids select 'doc', id from public.pet_documents where storage_path = 'h1/r8.pdf';

select tests.login_as((select v from ids where k='alice'));
insert into public.expenses (household_id, pet_id, amount_cents, spent_on, category_id, description, receipt_document_id)
values ((select v from ids where k='h1'), (select v from ids where k='rex'), 1200, current_date,
        (select id from public.expense_categories where slug = 'food' and household_id is null), 'Kibble', (select v from ids where k='doc')),
       ((select v from ids where k='h1'), (select v from ids where k='rex'), 500, current_date,
        (select id from public.expense_categories where slug = 'food' and household_id is null), 'Treats', null);
select lives_ok($$update public.expenses set description = 'Kibble (large bag)' where description = 'Kibble'$$, 'on Plus, expenses can be changed');

-- Users can't give themselves a plan or read billing events.
select throws_ok($$update public.subscriptions set plan_code = 'family' where household_id = (select v from ids where k='h1')$$,
                 '42501', null, 'a member cannot change the subscription');
select throws_ok($$select count(*) from public.billing_events$$, '42501', null, 'billing events are not readable');
select throws_ok($$insert into public.subscription_entitlements (household_id, subscription_id, entitlement, active)
                  select household_id, id, 'family', true from public.subscriptions limit 1$$, '42501', null, 'entitlements are not writable');

-- A payment problem: the plan lasts through the grace period only.
select tests.logout();
update public.subscriptions set status = 'in_grace_period', current_period_end = now() - interval '1 day', grace_period_ends_at = now() + interval '5 days'
 where household_id = (select v from ids where k='h1');
select is(public.pp_household_plan((select v from ids where k='h1'))::text, 'plus', 'Plus continues during the grace period');
update public.subscriptions set grace_period_ends_at = now() - interval '1 minute' where household_id = (select v from ids where k='h1');
select is(public.pp_household_plan((select v from ids where k='h1'))::text, 'free', '…and ends with it');
select tests.login_as((select v from ids where k='alice'));

-- The plan ends.
select tests.logout();
update public.subscriptions set plan_code = 'plus', status = 'expired', current_period_end = now() - interval '1 day'
 where household_id = (select v from ids where k='h1');
select tests.login_as((select v from ids where k='alice'));
select is(public.pp_household_plan((select v from ids where k='h1'))::text, 'free', 'after expiry the household is on Free');
select is((select count(*)::int from public.expenses), 2, 'expenses are still visible');
select throws_like($$update public.expenses set description = 'Changed' where description = 'Treats'$$, 'PLAN_LIMIT:expenses', 'but they are read-only');
select throws_like($$insert into public.expenses (household_id, pet_id, amount_cents, spent_on, category_id)
                     values ((select v from ids where k='h1'), (select v from ids where k='rex'), 100, current_date,
                             (select id from public.expense_categories where slug = 'food' and household_id is null))$$,
                   'PLAN_LIMIT:expenses', 'and no new ones can be added');
select lives_ok($$delete from public.pet_documents where id = (select v from ids where k='doc')$$, 'deleting a linked document still works (the database clears the link)');
select is((select receipt_document_id from public.expenses where description = 'Kibble (large bag)'), null, '…and the link is cleared');
select lives_ok($$delete from public.expenses where description = 'Treats'$$, 'read-only data can be deleted');

-- A server job (no signed-in user) is not blocked.
select tests.logout();
select lives_ok($$update public.expenses set payment_notes = 'tidied by a job' where household_id = (select v from ids where k='h1')$$, 'server jobs are not blocked');

select * from finish();
rollback;
