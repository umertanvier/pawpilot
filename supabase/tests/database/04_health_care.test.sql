-- Phase 4 security tests: health records, medications & dose logs, vaccinations, appointments,
-- calendar, reminders, notifications, push tokens, preferences and the time-zone change rule.
begin;
\ir ../helpers.psql
select plan(36);

create temporary table ids (k text primary key, v uuid) on commit drop;
grant all on ids to anon, authenticated;
insert into ids values
  ('alice', tests.create_user('alice4@example.com')),
  ('bob',   tests.create_user('bob4@example.com')),
  ('fam',   tests.create_user('fam4@example.com')),
  ('care',  tests.create_user('care4@example.com')),
  ('peek',  tests.create_user('peek4@example.com'));

select tests.login_as((select v from ids where k='alice'));
insert into ids select 'h1', public.create_household('Alice Home', 'America/New_York');
insert into public.pets (household_id, name, species) values ((select v from ids where k='h1'), 'Rex', 'dog');
select tests.login_as((select v from ids where k='bob'));
insert into ids select 'h2', public.create_household('Bob Home', 'America/Denver');
insert into public.contacts (household_id, kind, name) values ((select v from ids where k='h2'), 'vet_clinic', 'Bob Vet');
select tests.logout();
insert into ids select 'rex', id from public.pets where name = 'Rex';
insert into ids select 'bobvet', id from public.contacts where name = 'Bob Vet';

-- fam: sees health, can't edit. care: sees health, can log doses. peek: can see the pet only.
update public.subscriptions set plan_code = 'family', current_period_end = now() + interval '30 days' where household_id = (select v from ids where k='h1');
insert into public.household_members (household_id, user_id, role)
select (select v from ids where k='h1'), v, r::public.pp_household_role
from (values ('fam','family'), ('care','caregiver'), ('peek','caregiver')) x(n, r) join ids on ids.k = x.n;
insert into public.pet_permissions (household_id, pet_id, member_id, can_view, can_view_health, can_edit_records, can_complete_tasks)
select (select v from ids where k='h1'), (select v from ids where k='rex'), m.id, true,
       ids.k in ('fam','care'), false, ids.k = 'care'
from public.household_members m join ids on ids.v = m.user_id where ids.k in ('fam','care','peek');

-- ── Health records ──────────────────────────────────────────────────────────
select tests.login_as((select v from ids where k='alice'));
select lives_ok($$insert into public.health_records (household_id, pet_id, record_type, occurred_on, title)
                  values ((select v from ids where k='h1'), (select v from ids where k='rex'), 'vet_visit', '2026-11-01', 'Annual exam')$$,
                'owner adds a health record');
insert into ids select 'rec', id from public.health_records where title = 'Annual exam';
update public.health_records set title = 'Annual wellness exam', notes = 'All good' where id = (select v from ids where k='rec');
select is((select changes -> 'title' ->> 'to' from public.health_record_revisions where health_record_id = (select v from ids where k='rec')),
          'Annual wellness exam', 'edits keep a history of old and new values');
select is((select changes -> 'title' ->> 'from' from public.health_record_revisions where health_record_id = (select v from ids where k='rec')),
          'Annual exam', 'the old value is kept too');
select throws_ok($$insert into public.health_records (household_id, pet_id, record_type, occurred_on, title)
                   values ((select v from ids where k='h1'), (select v from ids where k='rex'), 'medication', '2026-11-01', 'x')$$,
                 '23514', null, 'medications live in their own table, not as loose records');
select throws_ok($$insert into public.health_records (household_id, pet_id, record_type, occurred_on, title, provider_contact_id)
                   values ((select v from ids where k='h1'), (select v from ids where k='rex'), 'vet_visit', '2026-11-01', 'x', (select v from ids where k='bobvet'))$$,
                 '23514', null, 'a record cannot point at another household''s vet');

-- ── Medications & dose logs ─────────────────────────────────────────────────
select throws_ok($$insert into public.medications (household_id, pet_id, name, dosage_text, frequency_text)
                   values ((select v from ids where k='h1'), (select v from ids where k='rex'), 'Apoquel', '', 'twice daily')$$,
                 '23514', null, 'a medication needs its dose written out');
insert into public.medications (household_id, pet_id, name, dosage_text, frequency_text)
values ((select v from ids where k='h1'), (select v from ids where k='rex'), 'Apoquel', '1 tablet (16 mg)', 'twice daily with food');
insert into ids select 'med', id from public.medications where name = 'Apoquel';
insert into public.reminders (household_id, pet_id, source_type, source_id, category, title, rrule, times_of_day, start_date, timezone)
values ((select v from ids where k='h1'), (select v from ids where k='rex'), 'medication_schedule', (select v from ids where k='med'),
        'medication', 'Apoquel for Rex', 'FREQ=DAILY;INTERVAL=1', '{08:00,20:00}', '2026-11-01', 'America/New_York');
insert into ids select 'rem', id from public.reminders where title = 'Apoquel for Rex';
insert into public.reminders (household_id, pet_id, source_type, category, title, dtstart, start_date, timezone)
values ((select v from ids where k='h1'), (select v from ids where k='rex'), 'appointment', 'appointment', 'Vet visit for Rex',
        '2026-12-01 15:00+00', '2026-12-01', 'America/New_York');
select tests.logout();
insert into public.reminder_occurrences (household_id, reminder_id, pet_id, scheduled_for, status)
values ((select v from ids where k='h1'), (select v from ids where k='rem'), (select v from ids where k='rex'), '2026-11-02 13:00+00', 'notified'),
       ((select v from ids where k='h1'), (select v from ids where k='rem'), (select v from ids where k='rex'), '2030-01-01 13:00+00', 'scheduled'),
       ((select v from ids where k='h1'), (select v from ids where k='rem'), (select v from ids where k='rex'), '2030-01-02 13:00+00', 'completed');
insert into ids select 'occ', id from public.reminder_occurrences where scheduled_for = '2026-11-02 13:00+00';
select throws_ok($$insert into public.reminder_occurrences (household_id, reminder_id, scheduled_for)
                   values ((select v from ids where k='h1'), (select v from ids where k='rem'), '2026-11-02 13:00+00')$$,
                 '23505', null, 'the same reminder can never have two occurrences at the same moment');

select tests.login_as((select v from ids where k='care'));
select is((select count(*)::int from public.medications), 1, 'a caregiver with health access sees medications');
select lives_ok($$insert into public.medication_logs (household_id, pet_id, medication_id, occurrence_id, status)
                  values ((select v from ids where k='h1'), (select v from ids where k='rex'), (select v from ids where k='med'), (select v from ids where k='occ'), 'given')$$,
                'a caregiver can log a dose as themselves');
select throws_ok($$insert into public.medication_logs (household_id, pet_id, medication_id, status, logged_by)
                   values ((select v from ids where k='h1'), (select v from ids where k='rex'), (select v from ids where k='med'), 'given', (select v from ids where k='alice'))$$,
                 '42501', null, 'nobody can log a dose in someone else''s name');
select throws_ok($$insert into public.medication_logs (household_id, pet_id, medication_id, occurrence_id, status)
                   values ((select v from ids where k='h1'), (select v from ids where k='rex'), (select v from ids where k='med'), (select v from ids where k='occ'), 'skipped')$$,
                 '23505', null, 'one administration record per scheduled dose');
update public.medications set dosage_text = '2 tablets';
select is((select dosage_text from public.medications), '1 tablet (16 mg)', 'logging doses doesn''t allow changing the medication');
select throws_ok($$insert into public.reminder_occurrences (household_id, reminder_id, scheduled_for)
                   values ((select v from ids where k='h1'), (select v from ids where k='rem'), '2026-11-05 13:00+00')$$,
                 '42501', null, 'people cannot create reminder occurrences directly');

select tests.login_as((select v from ids where k='fam'));
select throws_ok($$insert into public.medications (household_id, pet_id, name, dosage_text, frequency_text)
                   values ((select v from ids where k='h1'), (select v from ids where k='rex'), 'X', '1', '1')$$,
                 '42501', null, 'a family member without edit rights cannot add medications');
select throws_ok($$insert into public.medication_logs (household_id, pet_id, medication_id, status)
                   values ((select v from ids where k='h1'), (select v from ids where k='rex'), (select v from ids where k='med'), 'given')$$,
                 '42501', null, 'logging doses needs the "complete tasks" permission');

select tests.login_as((select v from ids where k='peek'));
select is((select count(*)::int from public.health_records), 0, 'without health access: no health records');
select is((select count(*)::int from public.medications), 0, 'without health access: no medications');
select is((select count(*)::int from public.medication_logs), 0, 'without health access: no dose logs');
select is((select count(*)::int from public.reminders where category = 'medication'), 0, 'without health access: medication reminders are hidden');
select is((select count(*)::int from public.reminders where category = 'appointment'), 1, 'appointment reminders stay visible to people who can see the pet');

select tests.login_as((select v from ids where k='bob'));
select is((select count(*)::int from public.health_records) + (select count(*)::int from public.medications)
          + (select count(*)::int from public.reminders) + (select count(*)::int from public.reminder_occurrences),
          0, 'another household sees none of it');

-- ── Vaccinations: due dates only from the owner or a confirmed document ─────
select tests.login_as((select v from ids where k='alice'));
select throws_ok($$insert into public.vaccinations (household_id, pet_id, vaccine_name, administered_on, next_due_on)
                   values ((select v from ids where k='h1'), (select v from ids where k='rex'), 'Rabies', '2026-03-14', '2029-03-14')$$,
                 '23514', null, 'a next-due date must say where it came from');
select throws_ok($$insert into public.vaccinations (household_id, pet_id, vaccine_name, administered_on, next_due_on, next_due_provenance)
                   values ((select v from ids where k='h1'), (select v from ids where k='rex'), 'Rabies', '2026-03-14', '2029-03-14', 'ai_unconfirmed')$$,
                 '23514', null, 'an unconfirmed AI guess can never be a due date');
select lives_ok($$insert into public.vaccinations (household_id, pet_id, vaccine_name, administered_on, next_due_on, next_due_provenance)
                  values ((select v from ids where k='h1'), (select v from ids where k='rex'), 'Rabies', '2026-03-14', '2029-03-14', 'owner_entered')$$,
                'an owner-entered due date is accepted');

-- ── Calendar events without a pet ───────────────────────────────────────────
select tests.login_as((select v from ids where k='fam'));
select lives_ok($$insert into public.calendar_events (household_id, title, start_date, timezone)
                  values ((select v from ids where k='h1'), 'Buy dog food', '2026-11-20', 'America/New_York')$$,
                'family can add a household event');
select tests.login_as((select v from ids where k='care'));
select throws_ok($$insert into public.calendar_events (household_id, title, start_date, timezone)
                   values ((select v from ids where k='h1'), 'x', '2026-11-20', 'America/New_York')$$,
                 '42501', null, 'a caregiver cannot add household events');
select is((select count(*)::int from public.calendar_events), 1, 'but everyone in the household sees them');

-- ── Notifications, devices, preferences, feeds: private to each person ──────
select tests.logout();
insert into public.notifications (user_id, household_id, category, title, body, dedupe_key)
values ((select v from ids where k='alice'), (select v from ids where k='h1'), 'medication', 'Dose due', 'Apoquel for Rex', 'k1');
select throws_ok($$insert into public.notifications (user_id, category, title, body, dedupe_key)
                   values ((select v from ids where k='alice'), 'medication', 'Dose due', 'again', 'k1')$$,
                 '23505', null, 'the same notification is never created twice');
select tests.login_as((select v from ids where k='alice'));
select lives_ok($$update public.notifications set read_at = now()$$, 'you can mark your notifications read');
select throws_ok($$update public.notifications set title = 'changed'$$, '42501', null, 'but not change what they say');
select throws_ok($$select count(*) from public.notification_deliveries$$, '42501', null, 'delivery records are server-only');
insert into public.push_tokens (user_id, expo_push_token, platform) values (auth.uid(), 'ExponentPushToken[abcdefghijkl]', 'ios');
select throws_ok($$insert into public.user_notification_preferences (user_id, quiet_hours_start) values (auth.uid(), '22:00')$$,
                 '23514', null, 'quiet hours need both a start and an end');
select tests.login_as((select v from ids where k='fam'));
select is((select count(*)::int from public.notifications) + (select count(*)::int from public.push_tokens), 0,
          'other members can''t see your notifications or devices');

-- ── Moving the household to another time zone ───────────────────────────────
select tests.login_as((select v from ids where k='alice'));
update public.households set timezone = 'America/Los_Angeles' where id = (select v from ids where k='h1');
select tests.logout();
select is((select timezone from public.reminders where id = (select v from ids where k='rem')), 'America/Los_Angeles',
          'reminders follow the household to its new time zone');
select is((select array_agg(status::text order by scheduled_for) from public.reminder_occurrences where reminder_id = (select v from ids where k='rem')),
          array['notified', 'completed'], 'future not-yet-handled doses are rebuilt; history is kept');

select is((select count(*)::int from public.audit_logs where action in ('medication.created', 'medication_log.created')), 2,
          'medications and dose logs are audited');

select * from finish();
rollback;
