-- Phase 5 security tests: member limit from the plan, invitations, care tasks & assignments &
-- completions, sitter window (before / during / after / revoked), sitter instructions, handover
-- reports, share links, ownership transfer, member names.
begin;
\ir ../helpers.psql
select plan(44);

create temporary table ids (k text primary key, v uuid) on commit drop;
grant all on ids to anon, authenticated;
insert into ids values
  ('alice', tests.create_user('alice5@example.com')),
  ('bob',   tests.create_user('bob5@example.com')),
  ('fam',   tests.create_user('fam5@example.com')),
  ('care',  tests.create_user('care5@example.com')),
  ('sit',   tests.create_user('sit5@example.com'));

select tests.login_as((select v from ids where k='alice'));
insert into ids select 'h1', public.create_household('Alice Home', 'America/New_York');
insert into public.pets (household_id, name, species) values ((select v from ids where k='h1'), 'Rex', 'dog');
select tests.login_as((select v from ids where k='bob'));
insert into ids select 'h2', public.create_household('Bob Home', 'America/Denver');
select tests.logout();
insert into ids select 'rex', id from public.pets where name = 'Rex';

-- ── Plan limit on members ──────────────────────────────────────────────────
select throws_like($$insert into public.household_members (household_id, user_id, role)
                     values ((select v from ids where k='h1'), (select v from ids where k='fam'), 'family')$$,
                   'PLAN_LIMIT:maxMembers', 'the Free plan allows one member (the owner)');
update public.subscriptions set plan_code = 'family', current_period_end = now() + interval '30 days' where household_id = (select v from ids where k='h1');
insert into public.household_members (household_id, user_id, role)
select (select v from ids where k='h1'), v, r::public.pp_household_role
from (values ('fam','family'), ('care','caregiver'), ('sit','sitter')) x(n, r) join ids on ids.k = x.n;
insert into public.pet_permissions (household_id, pet_id, member_id, can_view, can_view_health, can_edit_records, can_complete_tasks)
select (select v from ids where k='h1'), (select v from ids where k='rex'), m.id, true, ids.k in ('fam','care'), ids.k = 'fam', true
from public.household_members m join ids on ids.v = m.user_id where ids.k in ('fam','care','sit');
insert into ids select 'm_fam', id from public.household_members where user_id = (select v from ids where k='fam');
insert into ids select 'm_care', id from public.household_members where user_id = (select v from ids where k='care');
insert into ids select 'm_sit', id from public.household_members where user_id = (select v from ids where k='sit');

-- ── Member names ────────────────────────────────────────────────────────────
select tests.login_as((select v from ids where k='care'));
select is((select count(*)::int from public.member_profiles), 4, 'a member sees the names of everyone in the household');
select is((select count(*)::int from public.member_profiles where id = (select v from ids where k='bob')), 0, '…but not of strangers');
select is((select count(*)::int from public.profiles where id <> (select v from ids where k='care')), 0, 'and still cannot read their full profiles');

-- ── Invitations ─────────────────────────────────────────────────────────────
select tests.logout();
insert into public.household_invitations (household_id, email, role, token_hash, expires_at, invited_by)
values ((select v from ids where k='h1'), 'new5@example.com', 'caregiver', repeat('a', 64), now() + interval '7 days', (select v from ids where k='alice'));
select throws_ok($$insert into public.household_invitations (household_id, email, role, token_hash, expires_at)
                   values ((select v from ids where k='h1'), 'NEW5@example.com', 'family', repeat('b', 64), now() + interval '7 days')$$,
                 '23505', null, 'one pending invitation per email address (case-insensitive)');
select throws_ok($$insert into public.household_invitations (household_id, email, role, token_hash, expires_at)
                   values ((select v from ids where k='h1'), 'x5@example.com', 'owner', repeat('c', 64), now() + interval '7 days')$$,
                 '23514', null, 'nobody can be invited as owner');
select throws_ok($$insert into public.household_invitations (household_id, email, role, token_hash, expires_at)
                   values ((select v from ids where k='h1'), 'y5@example.com', 'sitter', repeat('d', 64), now() + interval '7 days')$$,
                 '23514', null, 'a sitter invitation needs a start and end');
select tests.login_as((select v from ids where k='alice'));
select is((select count(*)::int from public.household_invitations), 1, 'the owner sees invitations');
select throws_ok($$insert into public.household_invitations (household_id, email, role, token_hash, expires_at)
                   values ((select v from ids where k='h1'), 'z5@example.com', 'family', repeat('e', 64), now() + interval '7 days')$$,
                 '42501', null, 'invitations are only written by the server');
select tests.login_as((select v from ids where k='fam'));
select is((select count(*)::int from public.household_invitations), 0, 'other members do not see invitations');
select tests.login_as((select v from ids where k='bob'));
select is((select count(*)::int from public.household_invitations), 0, 'another household sees none');

-- ── Care tasks ──────────────────────────────────────────────────────────────
select tests.login_as((select v from ids where k='fam'));
select lives_ok($$insert into public.care_tasks (household_id, pet_id, task_type, title, start_date, local_time, rrule, timezone)
                  values ((select v from ids where k='h1'), (select v from ids where k='rex'), 'feeding', 'Breakfast', '2026-11-01', '07:30', 'FREQ=DAILY;INTERVAL=1', 'America/New_York')$$,
                'a family member creates a feeding task');
insert into ids select 'task', id from public.care_tasks where title = 'Breakfast';
select lives_ok($$insert into public.task_assignments (household_id, care_task_id, member_id)
                  values ((select v from ids where k='h1'), (select v from ids where k='task'), (select v from ids where k='m_care'))$$,
                'family assigns the task to the caregiver');
select throws_ok($$insert into public.task_assignments (household_id, care_task_id, member_id)
                   values ((select v from ids where k='h1'), (select v from ids where k='task'), (select id from public.household_members where user_id = (select v from ids where k='bob')))$$,
                 '23514', null, 'a task cannot be assigned to someone outside the household');
select tests.login_as((select v from ids where k='care'));
select is((select count(*)::int from public.care_tasks), 1, 'the caregiver sees the task');
update public.care_tasks set title = 'Dinner' where id = (select v from ids where k='task');
select is((select title from public.care_tasks where id = (select v from ids where k='task')), 'Breakfast', 'the caregiver cannot edit tasks (the update is filtered out by RLS)');
select lives_ok($$insert into public.task_completions (household_id, care_task_id, status, note)
                  values ((select v from ids where k='h1'), (select v from ids where k='task'), 'completed', 'Ate everything')$$,
                'the caregiver marks it done');
select is((select completed_by from public.task_completions where note = 'Ate everything'), (select v from ids where k='care'), 'the completion is recorded as the caregiver');
select throws_ok($$insert into public.task_completions (household_id, care_task_id, status, completed_by)
                   values ((select v from ids where k='h1'), (select v from ids where k='task'), 'completed', (select v from ids where k='alice'))$$,
                 '42501', null, 'nobody can complete a task as someone else');
select throws_ok($$insert into public.task_assignments (household_id, care_task_id, member_id)
                   values ((select v from ids where k='h1'), (select v from ids where k='task'), (select v from ids where k='m_fam'))$$,
                 '42501', null, 'caregivers cannot assign tasks');
select tests.login_as((select v from ids where k='bob'));
select is((select count(*)::int from public.care_tasks), 0, 'another household sees no tasks');
select is((select count(*)::int from public.task_completions), 0, '…and no completions');
select is((select count(*)::int from public.audit_logs where entity_type = 'task_completion'), 0, '…and none of the activity');
select tests.login_as((select v from ids where k='alice'));
select is((select count(*)::int from public.audit_logs where entity_type = 'task_completion'), 1, 'the owner sees the completion in the activity feed');

-- ── Sitter window: before / during / after / revoked ────────────────────────
select tests.logout();
-- Sitter access can't be created on a plan without Sitter Mode.
update public.subscriptions set plan_code = 'plus' where household_id = (select v from ids where k='h1');
select throws_like($$insert into public.sitter_access (household_id, member_id, starts_at, expires_at)
                     values ((select v from ids where k='h1'), (select v from ids where k='m_sit'), now() + interval '1 day', now() + interval '3 days')$$,
                   'PLAN_LIMIT:sitterMode', 'Sitter Mode needs the Family plan');
update public.subscriptions set plan_code = 'family' where household_id = (select v from ids where k='h1');
insert into public.sitter_access (household_id, member_id, starts_at, expires_at, visible_sections)
values ((select v from ids where k='h1'), (select v from ids where k='m_sit'), now() + interval '1 day', now() + interval '3 days', '{"health": true}');
insert into ids select 'sa', id from public.sitter_access where member_id = (select v from ids where k='m_sit');
insert into public.sitter_instructions (household_id, sitter_access_id, feeding, pet_ids)
values ((select v from ids where k='h1'), (select v from ids where k='sa'), 'One cup at 7 and 6', array[(select v from ids where k='rex')]);
insert into public.care_tasks (household_id, pet_id, task_type, title, start_date, local_time, timezone, sitter_access_id)
values ((select v from ids where k='h1'), (select v from ids where k='rex'), 'walking', 'Evening walk', '2026-11-01', '18:00', 'America/New_York', (select v from ids where k='sa'));

select tests.login_as((select v from ids where k='sit'));
select is((select count(*)::int from public.pets), 0, 'before the window: the sitter sees no pets');
select is((select count(*)::int from public.sitter_instructions), 0, 'before the window: no instructions');
select is((select count(*)::int from public.care_tasks), 0, 'before the window: no tasks');
select tests.logout();
update public.sitter_access set starts_at = now() - interval '1 hour' where id = (select v from ids where k='sa');
select tests.login_as((select v from ids where k='sit'));
select is((select count(*)::int from public.pets), 1, 'during the window: the sitter sees the pet');
select is((select feeding from public.sitter_instructions), 'One cup at 7 and 6', 'during the window: the feeding instructions');
select is((select string_agg(title, ',') from public.care_tasks), 'Evening walk', 'during the window: only the sitter''s tasks, not the family''s');
select lives_ok($$insert into public.task_completions (household_id, care_task_id, status)
                  values ((select v from ids where k='h1'), (select id from public.care_tasks where title = 'Evening walk'), 'completed')$$,
                'the sitter marks a sitter task done');
update public.sitter_instructions set feeding = 'Whatever I like' where sitter_access_id = (select v from ids where k='sa');
select is((select feeding from public.sitter_instructions), 'One cup at 7 and 6', 'the sitter cannot change the instructions');
select is((select count(*)::int from public.medications), 0, 'the sitter sees no medications (no health permission)');
select tests.logout();
update public.sitter_access set revoked_at = now() where id = (select v from ids where k='sa');
select tests.login_as((select v from ids where k='sit'));
select is((select count(*)::int from public.pets) + (select count(*)::int from public.care_tasks) + (select count(*)::int from public.sitter_instructions), 0,
          'revoked: the sitter sees nothing at all');
select tests.logout();
update public.sitter_access set revoked_at = null, expires_at = now() - interval '1 minute' where id = (select v from ids where k='sa');
select tests.login_as((select v from ids where k='sit'));
select is((select count(*)::int from public.pets), 0, 'after the window: nothing again');

-- ── Handover reports & share links ──────────────────────────────────────────
select tests.login_as((select v from ids where k='care'));
select throws_ok($$insert into public.care_handover_reports (household_id, title, pet_ids)
                   values ((select v from ids where k='h1'), 'Weekend', array[(select v from ids where k='rex')])$$,
                 '42501', null, 'caregivers cannot create handover reports');
select tests.login_as((select v from ids where k='alice'));
insert into public.care_handover_reports (household_id, title, pet_ids) values ((select v from ids where k='h1'), 'Weekend', array[(select v from ids where k='rex')]);
select tests.logout();
insert into public.share_links (household_id, kind, subject_id, token_hash, snapshot, expires_at, created_by)
values ((select v from ids where k='h1'), 'handover_report', (select id from public.care_handover_reports where title = 'Weekend'), repeat('f', 64), '{}', now() + interval '7 days', (select v from ids where k='alice'));
select throws_ok($$insert into public.share_links (household_id, kind, subject_id, token_hash, snapshot, expires_at)
                   values ((select v from ids where k='h1'), 'handover_report', gen_random_uuid(), repeat('0', 64), '{}', now() + interval '100 days')$$,
                 '23514', null, 'share links live at most 90 days');
select tests.login_as((select v from ids where k='alice'));
select is((select count(*)::int from public.share_links), 1, 'the owner sees the share link');
select tests.login_as((select v from ids where k='fam'));
select is((select count(*)::int from public.share_links), 0, 'others do not (unless they made it)');

-- ── Ownership transfer ──────────────────────────────────────────────────────
select tests.login_as((select v from ids where k='fam'));
select throws_ok($$select public.pp_transfer_ownership((select v from ids where k='h1'), (select v from ids where k='m_fam'))$$,
                 '42501', null, 'only the owner can transfer ownership');
select tests.login_as((select v from ids where k='alice'));
select lives_ok($$select public.pp_transfer_ownership((select v from ids where k='h1'), (select v from ids where k='m_fam'))$$,
                'the owner hands the household to a family member');
select is((select role::text from public.household_members where id = (select v from ids where k='m_fam')), 'owner', 'the family member is now the owner');
select is((select role::text from public.household_members where user_id = (select v from ids where k='alice') and household_id = (select v from ids where k='h1')), 'family', 'the previous owner is now family');

select * from finish();
rollback;
