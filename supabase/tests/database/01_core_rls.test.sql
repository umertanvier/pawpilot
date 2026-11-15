-- Core security tests for Phase 1 tables.
-- Scenario: Alice owns household H1 (Family plan) with pets Rex and Luna.
--           Bob owns household H2 (Free plan) with pet Max.
--           Carol is a family member of H1 with view-only access to Rex.
--           Sam is a sitter in H1 with an OPEN window on Rex.
--           Sid is a sitter in H1 whose window EXPIRED. Fay is a sitter whose window is in the FUTURE.
--           Uma has not verified her email.
begin;
\ir ../helpers.psql
select plan(69);

-- ── Setup (as superuser) ────────────────────────────────────────────────────
create temporary table ids (k text primary key, v uuid) on commit drop;
grant all on ids to anon, authenticated;
insert into ids values
  ('alice', tests.create_user('alice@example.com', true, 'Alice Owner')),
  ('bob',   tests.create_user('bob@example.com')),
  ('carol', tests.create_user('carol@example.com')),
  ('sam',   tests.create_user('sam@example.com')),
  ('sid',   tests.create_user('sid@example.com')),
  ('fay',   tests.create_user('fay@example.com')),
  ('uma',   tests.create_user('uma@example.com', false));

select is((select count(*)::int from public.profiles), 7, 'a profile is created automatically for every new user');
select is((select full_name from public.profiles where id = (select v from ids where k='alice')), 'Alice Owner',
          'profile picks up full name from sign-up metadata');

-- Alice and Bob create households through the only allowed path.
select tests.login_as((select v from ids where k='alice'));
insert into ids select 'h1', public.create_household('Alice Home', 'America/Chicago');
select tests.login_as((select v from ids where k='bob'));
insert into ids select 'h2', public.create_household('Bob Home', 'America/Denver');
select tests.logout();

select is((select plan_code::text from public.subscriptions where household_id=(select v from ids where k='h1')), 'free',
          'new households start on the Free plan');

-- Upgrade H1 to Family (as the billing webhook would).
update public.subscriptions set plan_code='family', status='active', current_period_end=now()+interval '30 days'
 where household_id=(select v from ids where k='h1');

select tests.login_as((select v from ids where k='alice'));
insert into public.pets (household_id, name, species, created_by)
  values ((select v from ids where k='h1'), 'Rex', 'dog', (select v from ids where k='alice'));
insert into public.pets (household_id, name, species, created_by)
  values ((select v from ids where k='h1'), 'Luna', 'cat', (select v from ids where k='alice'));
select tests.login_as((select v from ids where k='bob'));
insert into public.pets (household_id, name, species, created_by)
  values ((select v from ids where k='h2'), 'Max', 'dog', (select v from ids where k='bob'));
select tests.logout();
insert into ids select 'rex', id from public.pets where name='Rex';
insert into ids select 'luna', id from public.pets where name='Luna';
insert into ids select 'max', id from public.pets where name='Max';

-- Members (Phase 5 will add invitation RPCs; inserted directly here).
insert into public.household_members (household_id, user_id, role)
select (select v from ids where k='h1'), v, r::public.pp_household_role
from (values ('carol','family'), ('sam','sitter'), ('sid','sitter'), ('fay','sitter')) x(name, r)
join ids on ids.k = x.name;

insert into public.pet_permissions (household_id, pet_id, member_id, can_view, can_view_health, can_complete_tasks)
select (select v from ids where k='h1'), (select v from ids where k='rex'), m.id, true, true, true
from public.household_members m join ids on ids.v = m.user_id where ids.k in ('carol','sam','sid','fay');

insert into public.sitter_access (household_id, member_id, starts_at, expires_at)
select (select v from ids where k='h1'), m.id,
       case ids.k when 'sam' then now() - interval '1 hour'
                  when 'sid' then now() - interval '3 days'
                  else now() + interval '2 days' end,
       case ids.k when 'sam' then now() + interval '1 day'
                  when 'sid' then now() - interval '1 day'
                  else now() + interval '4 days' end
from public.household_members m join ids on ids.v = m.user_id where ids.k in ('sam','sid','fay');

insert into ids select 'carol_member', id from public.household_members where user_id=(select v from ids where k='carol');

-- ── Anonymous visitors ──────────────────────────────────────────────────────
select tests.login_anon();
select throws_ok('select * from public.pets', '42501', null, 'anonymous visitors cannot read pets');
select throws_ok('select * from public.profiles', '42501', null, 'anonymous visitors cannot read profiles');
select throws_ok('select * from public.households', '42501', null, 'anonymous visitors cannot read households');
select throws_ok('select * from public.audit_logs', '42501', null, 'anonymous visitors cannot read audit logs');
select is((select count(*)::int from public.plan_definitions), 3, 'anonymous visitors CAN read public plan definitions');
select throws_ok($$select public.create_household('x')$$, '42501', null, 'anonymous visitors cannot create households');

-- ── Alice (owner of H1) ─────────────────────────────────────────────────────
select tests.login_as((select v from ids where k='alice'));
select is((select count(*)::int from public.pets), 2, 'owner sees exactly her own two pets');
select is((select count(*)::int from public.pets where id=(select v from ids where k='max')), 0,
          'owner cannot see another household''s pet even by ID');
select is((select count(*)::int from public.profiles), 1, 'a user sees only their own profile');
select throws_ok($$update public.profiles set email='hacker@example.com' where id=auth.uid()$$, '42501', null,
                 'users cannot change their email directly in the profile table');
select lives_ok($$update public.profiles set full_name='Alice A.', timezone='America/New_York' where id=auth.uid()$$,
                'users can edit allowed profile fields');
select throws_ok($$update public.profiles set timezone='Mars/Base' where id=auth.uid()$$, '23514', null,
                 'invalid time zones are rejected by the database');
select throws_ok($$update public.pets set household_id=(select v from ids where k='h2') where name='Rex'$$, '42501', null,
                 'pets cannot be moved to another household');
select is((select count(*)::int from public.households), 1, 'owner sees only her own household');
select lives_ok($$update public.households set name='Alice & Co' where id=(select v from ids where k='h1')$$,
                'owner can rename her household');
select throws_ok($$update public.households set owner_id=(select v from ids where k='bob')$$, '42501', null,
                 'ownership cannot be changed by a plain update');
select throws_ok($$select public.create_household('Second home')$$, '23505', 'ALREADY_OWNS_HOUSEHOLD',
                 'one account can own only one household');
select is((select count(*)::int from public.household_members where household_id=(select v from ids where k='h1')), 5,
          'owner sees all members of her household');
select is((select count(*)::int from public.pet_permissions), 4, 'owner sees all pet permissions in her household');
select is((select count(*)::int from public.subscriptions), 1, 'owner sees her household subscription');
select throws_ok($$update public.subscriptions set plan_code='family'$$, '42501', null,
                 'clients cannot change their subscription plan directly');
select throws_ok($$insert into public.subscriptions (household_id, plan_code) values ((select v from ids where k='h2'), 'family')$$,
                 '42501', null, 'clients cannot create subscriptions');
select ok((select count(*) from public.audit_logs where action='pet.created') = 2,
          'pet creation was written to the audit trail automatically');
select is((select count(*)::int from public.audit_logs where household_id=(select v from ids where k='h2')), 0,
          'owner cannot see another household''s audit trail');
select throws_ok($$insert into public.audit_logs (household_id, actor_label, action, entity_type) values (null, 'x', 'a.b', 'x')$$,
                 '42501', null, 'audit logs cannot be inserted directly');
select throws_ok($$select public.pp_audit((select v from ids where k='h2'), 'pet.updated', 'pet')$$,
                 '42501', null, 'a user cannot write audit entries into another household');
select throws_ok($$select public.pp_audit((select v from ids where k='h1'), 'account.changed', 'profile', null, null, '{"password":"x"}')$$,
                 '23514', null, 'audit details may never contain secrets such as passwords');
select throws_ok($$delete from public.audit_logs$$, '42501', null, 'audit logs cannot be deleted by users');
select throws_ok($$select public.pp_purge_user(auth.uid())$$, '42501', null, 'users cannot call the purge function');

-- ── Bob (owner of H2, Free plan) ────────────────────────────────────────────
select tests.login_as((select v from ids where k='bob'));
select is((select count(*)::int from public.pets), 1, 'Bob sees only his own pet');
update public.pets set name='Hacked' where id=(select v from ids where k='rex');
select tests.logout();
select is((select name from public.pets where id=(select v from ids where k='rex')), 'Rex',
          'another household cannot rename a pet by changing the ID (IDOR)');
select tests.login_as((select v from ids where k='bob'));
delete from public.pets where id=(select v from ids where k='rex');
select tests.logout();
select is((select count(*)::int from public.pets where id=(select v from ids where k='rex')), 1,
          'another household cannot delete a pet by changing the ID');
select tests.login_as((select v from ids where k='bob'));
select throws_ok($$insert into public.pets (household_id, name, species, created_by) values ((select v from ids where k='h1'), 'Sneaky', 'cat', auth.uid())$$,
                 '42501', null, 'a user cannot add a pet to someone else''s household');
select throws_ok($$insert into public.pets (household_id, name, species, created_by) values ((select v from ids where k='h2'), 'Second', 'cat', auth.uid())$$,
                 'P0001', 'PLAN_LIMIT:maxPets', 'the Free plan pet limit is enforced by the database');
select is((select count(*)::int from public.household_members where household_id=(select v from ids where k='h1')), 0,
          'Bob cannot list another household''s members');
select is((select count(*)::int from public.subscriptions where household_id=(select v from ids where k='h1')), 0,
          'Bob cannot see another household''s subscription');
select throws_ok($$insert into public.pet_permissions (household_id, pet_id, member_id, can_edit_records) values ((select v from ids where k='h1'), (select v from ids where k='luna'), (select v from ids where k='carol_member'), true)$$,
                 '42501', null, 'a user cannot grant permissions in another household');

-- ── Carol (family member, view-only on Rex) ─────────────────────────────────
select tests.login_as((select v from ids where k='carol'));
select is((select count(*)::int from public.pets), 1, 'family member sees only the pets she was given');
select is((select name from public.pets), 'Rex', 'family member sees Rex');
select is((select count(*)::int from public.pets where id=(select v from ids where k='luna')), 0,
          'family member cannot see a pet she has no permission for');
update public.pets set name='Renamed' where id=(select v from ids where k='rex');
select tests.logout();
select is((select name from public.pets where id=(select v from ids where k='rex')), 'Rex',
          'view-only member cannot edit the pet');
select tests.login_as((select v from ids where k='carol'));
update public.pet_permissions set can_edit_records=true where member_id in (select id from public.household_members where user_id=auth.uid());
select tests.logout();
select is((select count(*)::int from public.pet_permissions where can_edit_records), 0,
          'a member cannot upgrade her own permissions');
select tests.login_as((select v from ids where k='carol'));
update public.households set name='Carol rules';
select tests.logout();
select is((select name from public.households where id=(select v from ids where k='h1')), 'Alice & Co',
          'only the owner can rename the household');
select tests.login_as((select v from ids where k='carol'));
select is((select count(*)::int from public.household_members), 5, 'a family member can see who is in the household');
select is((select count(*)::int from public.pet_permissions), 1, 'a member sees only her own permission rows');
select is((select count(*)::int from public.subscriptions), 1, 'a member can see the household plan');
select ok((select count(*) from public.audit_logs where pet_id=(select v from ids where k='rex')) >= 1,
          'a member can see activity for pets she can view');
select is((select count(*)::int from public.audit_logs where pet_id=(select v from ids where k='luna')), 0,
          'a member cannot see activity for pets she cannot view');

-- ── Sitters ─────────────────────────────────────────────────────────────────
select tests.login_as((select v from ids where k='sam'));
select is((select count(*)::int from public.pets), 1, 'sitter with an open window sees the pet');
select ok(public.pp_has_pet_perm((select v from ids where k='rex'), 'view'), 'open-window sitter has view permission');
select ok(not public.pp_has_pet_perm((select v from ids where k='rex'), 'view_expenses'), 'sitter cannot view expenses');
select ok(not public.pp_has_pet_perm((select v from ids where k='rex'), 'view_documents'), 'sitter cannot view documents');
select ok(not public.pp_has_pet_perm((select v from ids where k='luna'), 'view'), 'sitter cannot see pets outside her assignment');
select tests.login_as((select v from ids where k='sid'));
select is((select count(*)::int from public.pets), 0, 'sitter whose access EXPIRED sees nothing');
-- Phase 5 (D-064): a sitter outside their window may still read the household's name and time zone
-- (so the app can say "your access opens on …"); pets and records stay hidden.
select is((select count(*)::int from public.households), 1, 'expired sitter still sees the household name only');
select tests.login_as((select v from ids where k='fay'));
select is((select count(*)::int from public.pets), 0, 'sitter whose window has NOT STARTED sees nothing');

-- Revoke Sam immediately.
select tests.logout();
update public.sitter_access set revoked_at = now()
 where member_id = (select id from public.household_members where user_id=(select v from ids where k='sam'));
select tests.login_as((select v from ids where k='sam'));
select is((select count(*)::int from public.pets), 0, 'revoked sitter loses access immediately');

-- ── Unverified user ─────────────────────────────────────────────────────────
select tests.login_as((select v from ids where k='uma'));
select throws_ok($$select public.create_household('Uma Home')$$, '42501', 'EMAIL_NOT_VERIFIED',
                 'users must verify their email before creating a household');

-- ── Storage ─────────────────────────────────────────────────────────────────
select tests.logout();
select is((select count(*)::int from storage.buckets where public), 0, 'no storage bucket is public');
insert into storage.objects (bucket_id, name) values ('pet-documents', 'household/x/pet/y/doc/original.pdf');
select tests.login_as((select v from ids where k='alice'));
select is((select count(*)::int from storage.objects), 0, 'signed-in users cannot list storage objects directly');

-- ── Plans ───────────────────────────────────────────────────────────────────
select tests.logout();
update public.subscriptions set current_period_end = now() - interval '1 day'
 where household_id=(select v from ids where k='h1');
select is(public.pp_household_plan((select v from ids where k='h1'))::text, 'free',
          'an expired paid plan falls back to Free');
select is((select count(*)::int from public.pets where household_id=(select v from ids where k='h1')), 2,
          'downgrading never deletes pets');

-- ── Account purge ───────────────────────────────────────────────────────────
select public.pp_purge_user((select v from ids where k='alice'));
select is((select count(*)::int from public.households where id=(select v from ids where k='h1')), 0,
          'purging an owner deletes the household she owns');
select is((select count(*)::int from public.pets where household_id=(select v from ids where k='h1')), 0,
          'purging an owner deletes the pets in her household');
select is((select count(*)::int from public.profiles where id=(select v from ids where k='alice')), 0,
          'purging removes the profile');
select is((select count(*)::int from public.pets where id=(select v from ids where k='max')), 1,
          'purging one user never touches another household');

select * from finish();
rollback;
