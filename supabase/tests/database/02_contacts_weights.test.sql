-- Phase 2 security tests: contacts (vets) and weight history.
begin;
\ir ../helpers.psql
select plan(24);

create temporary table ids (k text primary key, v uuid) on commit drop;
grant all on ids to anon, authenticated;
insert into ids values
  ('alice', tests.create_user('alice2@example.com')),
  ('bob',   tests.create_user('bob2@example.com')),
  ('carol', tests.create_user('carol2@example.com')),
  ('sam',   tests.create_user('sam2@example.com'));

select tests.login_as((select v from ids where k='alice'));
insert into ids select 'h1', public.create_household('Alice Home', 'America/Chicago');
insert into public.pets (household_id, name, species, created_by)
  values ((select v from ids where k='h1'), 'Rex', 'dog', auth.uid());
select tests.login_as((select v from ids where k='bob'));
insert into ids select 'h2', public.create_household('Bob Home', 'America/Denver');
select tests.logout();
insert into ids select 'rex', id from public.pets where name = 'Rex' and household_id = (select v from ids where k='h1');

select is((select onboarding_state->>'add_pet' from public.profiles where id=(select v from ids where k='alice')), 'done',
          'adding the first pet completes that onboarding step');

update public.subscriptions set plan_code = 'family', current_period_end = now() + interval '30 days' where household_id = (select v from ids where k='h1');
insert into public.household_members (household_id, user_id, role)
select (select v from ids where k='h1'), v, r::public.pp_household_role
from (values ('carol','family'), ('sam','sitter')) x(name, r) join ids on ids.k = x.name;
insert into public.pet_permissions (household_id, pet_id, member_id, can_view, can_view_health, can_edit_records)
select (select v from ids where k='h1'), (select v from ids where k='rex'), m.id, true, ids.k = 'carol', false
from public.household_members m join ids on ids.v = m.user_id where ids.k in ('carol','sam');
insert into public.sitter_access (household_id, member_id, starts_at, expires_at)
select (select v from ids where k='h1'), m.id, now() - interval '1 hour', now() + interval '1 day'
from public.household_members m where m.user_id = (select v from ids where k='sam');

-- ── Contacts ────────────────────────────────────────────────────────────────
select tests.login_as((select v from ids where k='alice'));
select lives_ok($$insert into public.contacts (household_id, kind, name, phone) values ((select v from ids where k='h1'), 'vet_clinic', 'Maple Street Animal Clinic', '(312) 555-0100')$$,
                'owner can add a vet');
insert into ids select 'vet', id from public.contacts where name = 'Maple Street Animal Clinic';
select throws_ok($$insert into public.contacts (household_id, kind, name, phone) values ((select v from ids where k='h1'), 'vet_clinic', 'Bad', 'call me maybe')$$,
                 '23514', null, 'phone numbers are validated');
select lives_ok($$update public.pets set primary_vet_id = (select v from ids where k='vet') where id = (select v from ids where k='rex')$$,
                'owner can set a pet''s primary vet');
select ok((select created_by = auth.uid() from public.contacts where id=(select v from ids where k='vet')), 'author is stamped from the session');

select tests.login_as((select v from ids where k='bob'));
select is((select count(*)::int from public.contacts), 0, 'another household cannot see the address book');
select throws_ok($$insert into public.contacts (household_id, kind, name) values ((select v from ids where k='h1'), 'other', 'Intruder')$$,
                 '42501', null, 'another household cannot add contacts');
insert into public.contacts (household_id, kind, name) values ((select v from ids where k='h2'), 'vet_clinic', 'Bob Vet');
insert into ids select 'bobvet', id from public.contacts where name = 'Bob Vet';
update public.contacts set name = 'Hacked' where id = (select v from ids where k='vet');
select tests.logout();
select is((select name from public.contacts where id=(select v from ids where k='vet')), 'Maple Street Animal Clinic',
          'another household cannot edit contacts');
select tests.login_as((select v from ids where k='alice'));
select throws_ok($$update public.pets set emergency_vet_id = (select v from ids where k='bobvet') where id = (select v from ids where k='rex')$$,
                 '23514', null, 'a pet cannot point at another household''s contact');

select tests.login_as((select v from ids where k='sam'));
select is((select count(*)::int from public.contacts), 1, 'a sitter inside the window can read vet contacts');
select throws_ok($$insert into public.contacts (household_id, kind, name) values ((select v from ids where k='h1'), 'other', 'Sitter add')$$,
                 '42501', null, 'a sitter cannot add contacts');

select tests.login_as((select v from ids where k='carol'));
select lives_ok($$insert into public.contacts (household_id, kind, name) values ((select v from ids where k='h1'), 'pharmacy', 'Corner Pharmacy')$$,
                'a family member can add contacts');

-- ── Weights ─────────────────────────────────────────────────────────────────
select tests.login_as((select v from ids where k='alice'));
select lives_ok($$insert into public.weight_measurements (household_id, pet_id, measured_on, weight, unit) values ((select v from ids where k='h1'), (select v from ids where k='rex'), current_date - 30, 61.2, 'lb')$$,
                'owner can record a weight');
select lives_ok($$insert into public.weight_measurements (household_id, pet_id, measured_on, weight, unit) values ((select v from ids where k='h1'), (select v from ids where k='rex'), current_date, 62.0, 'lb')$$,
                'owner can record a second weight');
select throws_ok($$insert into public.weight_measurements (household_id, pet_id, measured_on, weight, unit) values ((select v from ids where k='h1'), (select v from ids where k='rex'), current_date, -3, 'lb')$$,
                 '23514', null, 'impossible weights are rejected');
select throws_ok($$insert into public.weight_measurements (household_id, pet_id, measured_on, weight, unit) values ((select v from ids where k='h2'), (select v from ids where k='rex'), current_date, 5, 'lb')$$,
                 '23514', null, 'a weight cannot be filed under a different household (integrity check)');

select tests.login_as((select v from ids where k='carol'));
select is((select count(*)::int from public.weight_measurements), 2, 'a member with health permission sees weights');
select throws_ok($$insert into public.weight_measurements (household_id, pet_id, measured_on, weight, unit) values ((select v from ids where k='h1'), (select v from ids where k='rex'), current_date, 63, 'lb')$$,
                 '42501', null, 'a member without edit permission cannot add weights');
update public.weight_measurements set weight = 1;
select tests.logout();
select is((select count(*)::int from public.weight_measurements where weight = 1), 0, 'a member without edit permission cannot change weights');

select tests.login_as((select v from ids where k='sam'));
select is((select count(*)::int from public.weight_measurements), 0, 'a sitter without health permission cannot see weights');

select tests.login_as((select v from ids where k='bob'));
select is((select count(*)::int from public.weight_measurements), 0, 'another household cannot see weights');

select tests.logout();
select ok((select count(*) from public.audit_logs where action = 'weight.created') = 2, 'weight changes are audited');
select ok((select count(*) from public.audit_logs where action = 'contact.created' and household_id = (select v from ids where k='h1')) = 2,
          'contact changes are audited');

-- Deleting a vet clears the pet's link instead of failing.
delete from public.contacts where id = (select v from ids where k='vet');
select is((select primary_vet_id from public.pets where id=(select v from ids where k='rex')), null::uuid,
          'deleting a vet clears it from pets');

select * from finish();
rollback;
