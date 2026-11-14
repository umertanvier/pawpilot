-- Phase 3 security tests: documents, uploads, duplicates, AI extractions, review, confirmed
-- items, searchable chunks, job queue, quotas and private assistant chats.
begin;
\ir ../helpers.psql
select plan(32);

create temporary table ids (k text primary key, v uuid) on commit drop;
grant all on ids to anon, authenticated;
insert into ids values
  ('alice', tests.create_user('alice3@example.com')),
  ('bob',   tests.create_user('bob3@example.com')),
  ('carol', tests.create_user('carol3@example.com')),
  ('sam',   tests.create_user('sam3@example.com'));

select tests.login_as((select v from ids where k='alice'));
insert into ids select 'h1', public.create_household('Alice Home', 'America/Chicago');
insert into public.pets (household_id, name, species) values ((select v from ids where k='h1'), 'Rex', 'dog');
select tests.login_as((select v from ids where k='bob'));
insert into ids select 'h2', public.create_household('Bob Home', 'America/Denver');
insert into public.pets (household_id, name, species) values ((select v from ids where k='h2'), 'Bobcat', 'cat');
insert into public.contacts (household_id, kind, name) values ((select v from ids where k='h2'), 'vet_clinic', 'Bob Vet');
select tests.logout();
insert into ids select 'rex', id from public.pets where name = 'Rex';
insert into ids select 'bobcat', id from public.pets where name = 'Bobcat';
insert into ids select 'bobvet', id from public.contacts where name = 'Bob Vet';

update public.subscriptions set plan_code = 'family', current_period_end = now() + interval '30 days' where household_id = (select v from ids where k='h1');
insert into public.household_members (household_id, user_id, role)
select (select v from ids where k='h1'), v, r::public.pp_household_role
from (values ('carol','family'), ('sam','sitter')) x(name, r) join ids on ids.k = x.name;
insert into public.pet_permissions (household_id, pet_id, member_id, can_view, can_view_documents, can_manage_documents)
select (select v from ids where k='h1'), (select v from ids where k='rex'), m.id, true, ids.k = 'carol', false
from public.household_members m join ids on ids.v = m.user_id where ids.k in ('carol','sam');
insert into public.sitter_access (household_id, member_id, starts_at, expires_at)
select (select v from ids where k='h1'), m.id, now() - interval '1 hour', now() + interval '1 day'
from public.household_members m where m.user_id = (select v from ids where k='sam');

-- ── Documents ───────────────────────────────────────────────────────────────
select tests.login_as((select v from ids where k='alice'));
select lives_ok($$insert into public.pet_documents (household_id, pet_id, title, original_filename, mime_type, size_bytes, storage_path, sha256)
                  values ((select v from ids where k='h1'), (select v from ids where k='rex'), 'Rabies certificate', 'rabies.pdf',
                          'application/pdf', 1000, 'household/h1/doc/1.pdf', repeat('a', 64))$$,
                'owner can add a document');
insert into ids select 'doc', id from public.pet_documents where title = 'Rabies certificate';
select throws_ok($$insert into public.pet_documents (household_id, pet_id, title, original_filename, mime_type, size_bytes, storage_path, sha256)
                   values ((select v from ids where k='h1'), (select v from ids where k='rex'), 'Bad', 'x.exe',
                           'application/x-msdownload', 10, 'household/h1/doc/2', repeat('b', 64))$$,
                 '23514', null, 'only PDF, JPEG and PNG documents are allowed');
select ok((select search_tsv @@ to_tsquery('english', 'rabies') from public.pet_documents where id = (select v from ids where k='doc')),
          'documents are searchable by title');
select throws_ok($$update public.pet_documents set status = 'processing' where id = (select v from ids where k='doc')$$,
                 '23514', null, 'people cannot jump a document into "processing"');
select lives_ok($$update public.pet_documents set status = 'queued' where id = (select v from ids where k='doc')$$,
                'owner can send a document for reading');
select throws_ok($$update public.pet_documents set pet_id = (select v from ids where k='bobcat') where id = (select v from ids where k='doc')$$,
                 '23514', null, 'a document cannot be moved to another household''s pet');
select throws_ok($$update public.pet_documents set clinic_contact_id = (select v from ids where k='bobvet') where id = (select v from ids where k='doc')$$,
                 '23514', null, 'a document cannot point at another household''s clinic');

select tests.login_as((select v from ids where k='bob'));
select is((select count(*)::int from public.pet_documents), 0, 'another household cannot see documents');
select throws_ok($$insert into public.pet_documents (household_id, pet_id, title, original_filename, mime_type, size_bytes, storage_path, sha256)
                   values ((select v from ids where k='h1'), (select v from ids where k='rex'), 'Intruder', 'i.pdf',
                           'application/pdf', 10, 'household/h1/doc/x', repeat('c', 64))$$,
                 '42501', null, 'another household cannot add documents to my pet');
select throws_ok($$insert into public.document_upload_sessions (household_id, pet_id, user_id, filename, declared_type, size_bytes, chunk_size, total_chunks)
                   values ((select v from ids where k='h1'), (select v from ids where k='rex'), auth.uid(), 'x.pdf', 'application/pdf', 1000, 262144, 1)$$,
                 '42501', null, 'another household cannot start an upload for my pet');
delete from public.pet_documents where id = (select v from ids where k='doc');

select tests.login_as((select v from ids where k='carol'));
select is((select count(*)::int from public.pet_documents), 1, 'a member with "view documents" can see documents');
update public.pet_documents set title = 'Renamed by Carol';
select tests.login_as((select v from ids where k='sam'));
select is((select count(*)::int from public.pet_documents), 0, 'a sitter without document access sees no documents');
select tests.logout();
select is((select title from public.pet_documents where id = (select v from ids where k='doc')), 'Rabies certificate',
          'a view-only member cannot rename, and another household cannot delete');

-- Background worker (server role) moves it along; the owner then confirms.
update public.pet_documents set status = 'processing' where id = (select v from ids where k='doc');
update public.pet_documents set status = 'review_required' where id = (select v from ids where k='doc');
insert into public.document_extractions (household_id, document_id, version, status, model_classify, model_extract, prompt_version, schema_version, classified_type)
values ((select v from ids where k='h1'), (select v from ids where k='doc'), 1, 'succeeded', 'm', 'm', 'p1', 's1', 'vaccination_certificate');
insert into ids select 'ext', id from public.document_extractions where document_id = (select v from ids where k='doc');
insert into public.document_chunks (household_id, document_id, pet_id, chunk_index, page, content)
values ((select v from ids where k='h1'), (select v from ids where k='doc'), (select v from ids where k='rex'), 0, 1,
        'Rabies vaccine given 03/14/2026 at Maple Street Animal Clinic. Next due 03/14/2029.');

select tests.login_as((select v from ids where k='alice'));
select is((select count(*)::int from public.document_extractions), 1, 'owner can read what the AI extracted');
select throws_ok($$insert into public.document_extractions (household_id, document_id, version, status, model_classify, model_extract, prompt_version, schema_version)
                   values ((select v from ids where k='h1'), (select v from ids where k='doc'), 2, 'succeeded', 'fake', 'fake', 'p', 's')$$,
                 '42501', null, 'people cannot write AI extractions (only the server can)');
select throws_ok($$update public.document_extractions set summary = 'edited'$$,
                 '42501', null, 'AI extractions are never edited');
select throws_ok($$insert into public.extraction_review_events (household_id, document_id, extraction_id, field_path, action, reviewer_id)
                   values ((select v from ids where k='h1'), (select v from ids where k='doc'), (select v from ids where k='ext'), 'fields.document_date', 'confirmed', (select v from ids where k='carol'))$$,
                 '42501', null, 'review actions are recorded only as yourself');
select lives_ok($$insert into public.extraction_review_events (household_id, document_id, extraction_id, field_path, action, reviewer_id)
                  values ((select v from ids where k='h1'), (select v from ids where k='doc'), (select v from ids where k='ext'), 'fields.document_date', 'confirmed', auth.uid())$$,
                'owner can record a review decision');
select lives_ok($$insert into public.confirmed_items (household_id, pet_id, document_id, extraction_id, kind, data, status)
                  values ((select v from ids where k='h1'), (select v from ids where k='rex'), (select v from ids where k='doc'), (select v from ids where k='ext'),
                          'vaccination', '{"name":"Rabies"}', 'awaiting_feature')$$,
                'owner can save confirmed details');
select lives_ok($$update public.pet_documents set status = 'confirmed' where id = (select v from ids where k='doc')$$,
                'owner can mark a reviewed document as confirmed');
select is((select count(*)::int from public.pp_search_chunks('rabies maple')), 1, 'owner finds the document text in search');

select tests.login_as((select v from ids where k='bob'));
select is((select count(*)::int from public.document_extractions), 0, 'another household cannot read extractions');
select is((select count(*)::int from public.confirmed_items), 0, 'another household cannot read confirmed details');
select is((select count(*)::int from public.pp_search_chunks('rabies maple')), 0, 'search never returns another household''s text');

select tests.login_as((select v from ids where k='sam'));
select is((select count(*)::int from public.document_chunks), 0, 'a sitter without document access cannot read document text');

-- ── Queue, quotas, usage ────────────────────────────────────────────────────
select tests.login_as((select v from ids where k='alice'));
select throws_ok($$select count(*) from public.jobs$$, '42501', null, 'people cannot see the work queue');
select throws_ok($$select public.pp_claim_jobs('me', 1)$$, '42501', null, 'people cannot claim background jobs');
select throws_ok($$select public.pp_consume_quota((select v from ids where k='h1'), 'ai_extractions', 1000)$$,
                 '42501', null, 'people cannot change their own AI allowance');
select tests.logout();
select is(array[public.pp_consume_quota((select v from ids where k='h1'), 'ai_messages', 2),
                public.pp_consume_quota((select v from ids where k='h1'), 'ai_messages', 2),
                public.pp_consume_quota((select v from ids where k='h1'), 'ai_messages', 2)],
          array[true, true, false], 'monthly AI allowance stops at the limit');

-- ── Assistant chats are private to each person ──────────────────────────────
select tests.login_as((select v from ids where k='carol'));
insert into public.assistant_conversations (household_id, user_id, title) values ((select v from ids where k='h1'), auth.uid(), 'Carol private');
select tests.logout();
insert into ids select 'conv', id from public.assistant_conversations where title = 'Carol private';
select tests.login_as((select v from ids where k='alice'));
select is((select count(*)::int from public.assistant_conversations), 0, 'even the owner cannot read another member''s assistant chat');
select throws_ok($$insert into public.assistant_messages (conversation_id, role, content)
                   values ((select v from ids where k='conv'), 'user', 'hi')$$,
                 '42501', null, 'nobody can write into another person''s chat');
select tests.logout();
select is((select count(*)::int from public.audit_logs where action = 'document.created'), 1, 'document uploads are audited');

select * from finish();
rollback;
