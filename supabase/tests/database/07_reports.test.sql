-- Phase 7 security tests: Vet Visit Prep plan gate and health permission, passport documents must
-- belong to the pet, emergency card / lost-pet pack readable by anyone who sees the pet but only
-- changed with "add and edit records", life-stage checklists (who may tick, who may change items),
-- checklist reminders, share-link document lists, and households kept apart.
begin;
\ir ../helpers.psql
select plan(29);

create temporary table ids (k text primary key, v uuid) on commit drop;
grant all on ids to anon, authenticated;
insert into ids values
  ('alice', tests.create_user('alice7@example.com')),
  ('bob',   tests.create_user('bob7@example.com')),
  ('fam',   tests.create_user('fam7@example.com')),
  ('care',  tests.create_user('care7@example.com'));

select tests.login_as((select v from ids where k='alice'));
insert into ids select 'h1', public.create_household('Alice Home', 'America/New_York');
insert into public.pets (household_id, name, species) values ((select v from ids where k='h1'), 'Rex', 'dog');
select tests.login_as((select v from ids where k='bob'));
insert into ids select 'h2', public.create_household('Bob Home', 'America/Denver');
insert into public.pets (household_id, name, species) values ((select v from ids where k='h2'), 'Bo', 'dog');
select tests.logout();
insert into ids select 'rex', id from public.pets where name = 'Rex';
insert into ids select 'bo', id from public.pets where name = 'Bo';

insert into public.pet_documents (household_id, pet_id, title, original_filename, mime_type, size_bytes, storage_path, sha256)
values ((select v from ids where k='h1'), (select v from ids where k='rex'), 'Rabies certificate', 'r.pdf', 'application/pdf', 10, 'h1/r7.pdf', repeat('a', 64)),
       ((select v from ids where k='h2'), (select v from ids where k='bo'), 'Bo invoice', 'b.pdf', 'application/pdf', 10, 'h2/b7.pdf', repeat('b', 64));
insert into ids select 'doc_rex', id from public.pet_documents where storage_path = 'h1/r7.pdf';
insert into ids select 'doc_bo', id from public.pet_documents where storage_path = 'h2/b7.pdf';
insert into public.appointments (household_id, pet_id, kind, title, starts_at, timezone)
values ((select v from ids where k='h2'), (select v from ids where k='bo'), 'vet', 'Bo checkup', now() + interval '3 days', 'America/Denver');
insert into ids select 'appt_bo', id from public.appointments where title = 'Bo checkup';

-- ── Vet Visit Prep ──────────────────────────────────────────────────────────
select tests.login_as((select v from ids where k='alice'));
select throws_like($$insert into public.vet_visit_preps (household_id, pet_id, title) values ((select v from ids where k='h1'), (select v from ids where k='rex'), 'Checkup')$$,
                   'PLAN_LIMIT:vetVisitPrep', 'the Free plan has no Vet Visit Prep');
select tests.logout();
update public.subscriptions set plan_code = 'family', current_period_end = now() + interval '30 days' where household_id = (select v from ids where k='h1');
-- Members: a family member who can see health and edit records; a caregiver who can only see the
-- pet and tick tasks.
insert into public.household_members (household_id, user_id, role)
select (select v from ids where k='h1'), v, r::public.pp_household_role
from (values ('fam','family'), ('care','caregiver')) x(n, r) join ids on ids.k = x.n;
insert into public.pet_permissions (household_id, pet_id, member_id, can_view, can_view_health, can_edit_records, can_complete_tasks)
select (select v from ids where k='h1'), (select v from ids where k='rex'), m.id, true, ids.k = 'fam', ids.k = 'fam', true
from public.household_members m join ids on ids.v = m.user_id where ids.k in ('fam','care');

select tests.login_as((select v from ids where k='alice'));
select lives_ok($$insert into public.vet_visit_preps (household_id, pet_id, title, document_ids) values ((select v from ids where k='h1'), (select v from ids where k='rex'), 'Checkup', array[(select v from ids where k='doc_rex')])$$,
                'Plus/Family: the owner prepares a visit with one of Rex’s documents');
select throws_like($$insert into public.vet_visit_preps (household_id, pet_id, title, document_ids) values ((select v from ids where k='h1'), (select v from ids where k='rex'), 'Sneaky', array[(select v from ids where k='doc_bo')])$$,
                   '%another pet or household%', 'a prep cannot include another household’s document');
select throws_like($$insert into public.vet_visit_preps (household_id, pet_id, title, appointment_id) values ((select v from ids where k='h1'), (select v from ids where k='rex'), 'Sneaky', (select v from ids where k='appt_bo'))$$,
                   '%another pet%', 'a prep cannot link another pet’s appointment');
select tests.login_as((select v from ids where k='fam'));
select is((select count(*)::int from public.vet_visit_preps), 1, 'a family member with "see health details" sees the prep');
select tests.login_as((select v from ids where k='care'));
select is((select count(*)::int from public.vet_visit_preps), 0, 'a caregiver without health access does not');
select throws_ok($$insert into public.vet_visit_preps (household_id, pet_id, title) values ((select v from ids where k='h1'), (select v from ids where k='rex'), 'Mine')$$,
                 '42501', null, '…and cannot make one');
select tests.login_as((select v from ids where k='bob'));
select is((select count(*)::int from public.vet_visit_preps), 0, 'another household sees no preps');

-- ── Health passport ─────────────────────────────────────────────────────────
select tests.login_as((select v from ids where k='alice'));
select lives_ok($$insert into public.health_passports (household_id, pet_id, document_ids) values ((select v from ids where k='h1'), (select v from ids where k='rex'), array[(select v from ids where k='doc_rex')])$$,
                'the owner sets up Rex’s passport');
select throws_like($$update public.health_passports set document_ids = array[(select v from ids where k='doc_bo')] where pet_id = (select v from ids where k='rex')$$,
                   '%another pet or household%', 'a passport cannot carry another household’s document');
select throws_ok($$update public.health_passports set sections = array['profile','passwords'] where pet_id = (select v from ids where k='rex')$$,
                 '23514', null, 'only known passport sections');
select tests.login_as((select v from ids where k='care'));
select is((select count(*)::int from public.health_passports), 0, 'a caregiver without health access cannot read the passport');

-- ── Emergency card & lost-pet pack ──────────────────────────────────────────
select tests.login_as((select v from ids where k='alice'));
select lives_ok($$insert into public.emergency_cards (household_id, pet_id, emergency_contacts, important_notes)
                  values ((select v from ids where k='h1'), (select v from ids where k='rex'), '[{"name":"Sam","phone":"555-0100"}]', 'Allergic to chicken')$$,
                'the owner fills in the emergency card');
select throws_ok($$update public.emergency_cards set emergency_contacts = '[{},{},{},{},{}]' where pet_id = (select v from ids where k='rex')$$,
                 '23514', null, 'at most four emergency contacts');
select lives_ok($$insert into public.lost_pet_packs (household_id, pet_id, last_seen) values ((select v from ids where k='h1'), (select v from ids where k='rex'), 'Elm Park, 6pm')$$,
                'the owner starts a lost-pet pack');
select tests.login_as((select v from ids where k='care'));
select is((select count(*)::int from public.emergency_cards), 1, 'a caregiver sees the emergency card');
select is((select count(*)::int from public.lost_pet_packs), 1, '…and the lost-pet pack');
update public.emergency_cards set important_notes = 'changed' where pet_id = (select v from ids where k='rex');
select tests.login_as((select v from ids where k='alice'));
select is((select important_notes from public.emergency_cards where pet_id = (select v from ids where k='rex')), 'Allergic to chicken',
          'a caregiver without "edit records" cannot change the card');
select tests.login_as((select v from ids where k='bob'));
select is((select count(*)::int from public.emergency_cards) + (select count(*)::int from public.lost_pet_packs), 0, 'another household sees neither');

-- ── Life-stage checklists ───────────────────────────────────────────────────
select tests.login_as((select v from ids where k='alice'));
insert into public.life_stage_checklists (household_id, pet_id, life_stage) values ((select v from ids where k='h1'), (select v from ids where k='rex'), 'adult_dog');
insert into ids select 'cl', id from public.life_stage_checklists where pet_id = (select v from ids where k='rex');
insert into public.checklist_items (household_id, checklist_id, template_key, title, category)
values ((select v from ids where k='h1'), (select v from ids where k='cl'), 'microchip', 'Check the microchip registration', 'records');
insert into ids select 'item', id from public.checklist_items where template_key = 'microchip';
select throws_ok($$insert into public.life_stage_checklists (household_id, pet_id, life_stage) values ((select v from ids where k='h1'), (select v from ids where k='rex'), 'adult_dog')$$,
                 '23505', null, 'one checklist per life stage per pet');
select throws_ok($$insert into public.life_stage_checklists (household_id, pet_id, life_stage) values ((select v from ids where k='h1'), (select v from ids where k='rex'), 'teenager')$$,
                 '23514', null, 'only known life stages');
select tests.login_as((select v from ids where k='care'));
select is((select count(*)::int from public.checklist_items), 1, 'a caregiver sees the checklist');
select lives_ok($$update public.checklist_items set completed_at = now(), note = 'Done at the vet' where id = (select v from ids where k='item')$$,
                '…ticks an item off');
select throws_like($$update public.checklist_items set title = 'Something else' where id = (select v from ids where k='item')$$,
                   '%add and edit records%', '…but cannot rename it');
select throws_ok($$insert into public.checklist_items (household_id, checklist_id, title) values ((select v from ids where k='h1'), (select v from ids where k='cl'), 'Mine')$$,
                 '42501', null, '…or add items');
select tests.login_as((select v from ids where k='bob'));
select is((select count(*)::int from public.checklist_items), 0, 'another household sees no checklist items');
select throws_ok($$insert into public.checklist_items (household_id, checklist_id, title) values ((select v from ids where k='h2'), (select v from ids where k='cl'), 'Planted')$$,
                 '42501', null, '…and cannot add to it');

-- ── Reminders and share links ───────────────────────────────────────────────
select tests.logout();
select lives_ok($$insert into public.reminders (household_id, pet_id, source_type, source_id, category, title, start_date, times_of_day, timezone)
                  values ((select v from ids where k='h1'), (select v from ids where k='rex'), 'checklist_item', (select v from ids where k='item'), 'checklist', 'Check the microchip registration', current_date + 1, array['09:00'::time], 'America/New_York')$$,
                'reminders can come from checklist items');
select has_column('public', 'share_links', 'document_ids', 'share links can list chosen documents');

select * from finish();
rollback;
