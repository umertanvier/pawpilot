-- Phase 6 security tests: plan gates (Pet Wallet / Vet Bill Rescue on Plus, insurance and claims on
-- Family, assistance applications on every plan), expense permissions per pet and for shared
-- expenses, categories, document links, insurance visibility, claim documents, vet estimates and
-- their items/explanations, comparisons, the assistance directory (verified listings only), issue
-- reports, applications, forecasts, audit details.
begin;
\ir ../helpers.psql
select plan(50);

create temporary table ids (k text primary key, v uuid) on commit drop;
grant all on ids to anon, authenticated;
insert into ids values
  ('alice', tests.create_user('alice6@example.com')),
  ('bob',   tests.create_user('bob6@example.com')),
  ('fam',   tests.create_user('fam6@example.com')),
  ('care',  tests.create_user('care6@example.com'));

select tests.login_as((select v from ids where k='alice'));
insert into ids select 'h1', public.create_household('Alice Home', 'America/New_York');
insert into public.pets (household_id, name, species) values ((select v from ids where k='h1'), 'Rex', 'dog');
select tests.login_as((select v from ids where k='bob'));
insert into ids select 'h2', public.create_household('Bob Home', 'America/Denver');
insert into public.pets (household_id, name, species) values ((select v from ids where k='h2'), 'Bo', 'dog');
select tests.logout();
insert into ids select 'rex', id from public.pets where name = 'Rex';
insert into ids select 'bo', id from public.pets where name = 'Bo';
insert into ids select 'cat_vet', id from public.expense_categories where slug = 'vet_visits' and household_id is null;
insert into ids select 'cat_food', id from public.expense_categories where slug = 'food' and household_id is null;

-- Documents (one for Rex, one for Bob's dog).
insert into public.pet_documents (id, household_id, pet_id, title, original_filename, mime_type, size_bytes, storage_path, sha256)
values (gen_random_uuid(), (select v from ids where k='h1'), (select v from ids where k='rex'), 'Invoice', 'i.pdf', 'application/pdf', 10, 'h1/i.pdf', repeat('a', 64)),
       (gen_random_uuid(), (select v from ids where k='h2'), (select v from ids where k='bo'), 'Bo invoice', 'b.pdf', 'application/pdf', 10, 'h2/b.pdf', repeat('b', 64));
insert into ids select 'doc_rex', id from public.pet_documents where storage_path = 'h1/i.pdf';
insert into ids select 'doc_bo', id from public.pet_documents where storage_path = 'h2/b.pdf';

-- ── Plan gates ──────────────────────────────────────────────────────────────
select tests.login_as((select v from ids where k='alice'));
select throws_like($$insert into public.expenses (household_id, pet_id, amount_cents, spent_on, category_id)
                     values ((select v from ids where k='h1'), (select v from ids where k='rex'), 1000, '2026-11-01', (select v from ids where k='cat_vet'))$$,
                   'PLAN_LIMIT:expenses', 'the Free plan has no Pet Wallet');
select throws_like($$insert into public.vet_estimates (household_id, pet_id, doc_kind) values ((select v from ids where k='h1'), (select v from ids where k='rex'), 'estimate')$$,
                   'PLAN_LIMIT:vetBillRescue', 'the Free plan has no estimate tools');
select lives_ok($$insert into public.assistance_applications (household_id, pet_id, program_snapshot)
                  values ((select v from ids where k='h1'), (select v from ids where k='rex'), '{"name":"Test program"}')$$,
                'assistance applications are on every plan');
select tests.logout();
update public.subscriptions set plan_code = 'plus', current_period_end = now() + interval '30 days' where household_id = (select v from ids where k='h1');
select tests.login_as((select v from ids where k='alice'));
select lives_ok($$insert into public.expenses (household_id, pet_id, amount_cents, spent_on, category_id, provider)
                  values ((select v from ids where k='h1'), (select v from ids where k='rex'), 12500, '2026-11-01', (select v from ids where k='cat_vet'), 'Lakeside Vet')$$,
                'Plus: the owner adds an expense');
select throws_like($$insert into public.insurance_policies (household_id, pet_id, insurer_name) values ((select v from ids where k='h1'), (select v from ids where k='rex'), 'Acme Pet')$$,
                   'PLAN_LIMIT:insurance', 'Plus: no insurance organizer');
select tests.logout();
update public.subscriptions set plan_code = 'family' where household_id = (select v from ids where k='h1');
update public.subscriptions set plan_code = 'family', current_period_end = now() + interval '30 days' where household_id = (select v from ids where k='h2');

-- Members: a family member with money permissions, a caregiver without.
insert into public.household_members (household_id, user_id, role)
select (select v from ids where k='h1'), v, r::public.pp_household_role
from (values ('fam','family'), ('care','caregiver')) x(n, r) join ids on ids.k = x.n;
insert into public.pet_permissions (household_id, pet_id, member_id, can_view, can_view_health, can_view_expenses, can_manage_expenses, can_view_insurance, can_view_documents)
select (select v from ids where k='h1'), (select v from ids where k='rex'), m.id, true, true, ids.k = 'fam', ids.k = 'fam', ids.k = 'fam', true
from public.household_members m join ids on ids.v = m.user_id where ids.k in ('fam','care');

-- ── Expenses ────────────────────────────────────────────────────────────────
select tests.login_as((select v from ids where k='alice'));
select lives_ok($$insert into public.expenses (household_id, pet_id, amount_cents, spent_on, category_id, description)
                  values ((select v from ids where k='h1'), null, 4000, '2026-11-02', (select v from ids where k='cat_food'), 'Shared food')$$,
                'the owner adds a shared (household-wide) expense');
select tests.login_as((select v from ids where k='fam'));
select is((select count(*)::int from public.expenses), 2, 'a family member with "view expenses" sees the pet’s and the shared expense');
select lives_ok($$insert into public.expenses (household_id, pet_id, amount_cents, spent_on, category_id)
                  values ((select v from ids where k='h1'), (select v from ids where k='rex'), 2000, '2026-11-03', (select v from ids where k='cat_food'))$$,
                '…and with "manage expenses" adds one');
select tests.login_as((select v from ids where k='care'));
select is((select count(*)::int from public.expenses), 0, 'a caregiver without expense permission sees none');
select throws_ok($$insert into public.expenses (household_id, pet_id, amount_cents, spent_on, category_id)
                   values ((select v from ids where k='h1'), (select v from ids where k='rex'), 100, '2026-11-03', (select v from ids where k='cat_food'))$$,
                 '42501', null, '…and cannot add one');
select tests.login_as((select v from ids where k='bob'));
select is((select count(*)::int from public.expenses), 0, 'another household sees nothing');
select throws_ok($$insert into public.expenses (household_id, pet_id, amount_cents, spent_on, category_id)
                   values ((select v from ids where k='h1'), (select v from ids where k='rex'), 100, '2026-11-03', (select v from ids where k='cat_food'))$$,
                 '42501', null, '…and cannot write into it');

select tests.login_as((select v from ids where k='alice'));
select throws_ok($$insert into public.expenses (household_id, pet_id, amount_cents, spent_on, category_id)
                   values ((select v from ids where k='h1'), (select v from ids where k='rex'), -5, '2026-11-03', (select v from ids where k='cat_food'))$$,
                 '23514', null, 'amounts cannot be negative');
select throws_ok($$insert into public.expenses (household_id, pet_id, amount_cents, spent_on, category_id, receipt_document_id)
                   values ((select v from ids where k='h1'), (select v from ids where k='rex'), 100, '2026-11-03', (select v from ids where k='cat_vet'), (select v from ids where k='doc_bo'))$$,
                 '23514', null, 'a receipt from another household is refused');
select lives_ok($$insert into public.expenses (household_id, pet_id, amount_cents, spent_on, category_id, receipt_document_id, kind)
                  values ((select v from ids where k='h1'), (select v from ids where k='rex'), 30000, '2026-12-01', (select v from ids where k='cat_vet'), (select v from ids where k='doc_rex'), 'estimated')$$,
                'an estimated expense with this pet’s receipt is fine');

-- Categories.
select lives_ok($$insert into public.expense_categories (household_id, name, slug) values ((select v from ids where k='h1'), 'Training', 'training')$$,
                'the owner adds a custom category');
insert into ids select 'cat_training', id from public.expense_categories where slug = 'training';
select throws_ok($$insert into public.expense_categories (household_id, name, slug, is_system) values (null, 'Hack', 'hack', true)$$,
                 '42501', null, 'nobody can add built-in categories');
select tests.login_as((select v from ids where k='bob'));
select is((select count(*)::int from public.expense_categories where slug = 'training'), 0, 'another household doesn’t see the custom category');
select ok((select count(*) from public.expense_categories where is_system) >= 8, 'everyone sees the built-in categories');
select throws_ok($$insert into public.expenses (household_id, pet_id, amount_cents, spent_on, category_id)
                   values ((select v from ids where k='h2'), (select v from ids where k='bo'), 100, '2026-11-03', (select v from ids where k='cat_training'))$$,
                 '23514', null, 'another household’s category cannot be used');

-- ── Insurance & claims ───────────────────────────────────────────────────────
select tests.login_as((select v from ids where k='alice'));
select lives_ok($$insert into public.insurance_policies (household_id, pet_id, insurer_name, policy_number, premium_cents, premium_interval, renewal_date, start_date)
                  values ((select v from ids where k='h1'), (select v from ids where k='rex'), 'Acme Pet', 'AP-1', 4500, 'monthly', '2027-03-01', '2026-03-01')$$,
                'Family: the owner adds a policy');
insert into ids select 'policy', id from public.insurance_policies where insurer_name = 'Acme Pet';
select throws_ok($$insert into public.insurance_policies (household_id, pet_id, insurer_name, premium_cents) values ((select v from ids where k='h1'), (select v from ids where k='rex'), 'X', 100)$$,
                 '23514', null, 'a premium needs to say how often it’s paid');
select lives_ok($$insert into public.insurance_claims (household_id, pet_id, policy_id, title, claimed_amount_cents)
                  values ((select v from ids where k='h1'), (select v from ids where k='rex'), (select v from ids where k='policy'), 'Ear infection', 25000)$$,
                'the owner starts a claim');
insert into ids select 'claim', id from public.insurance_claims where title = 'Ear infection';
select lives_ok($$insert into public.claim_documents (household_id, claim_id, document_id, role)
                  values ((select v from ids where k='h1'), (select v from ids where k='claim'), (select v from ids where k='doc_rex'), 'invoice')$$,
                'the invoice goes into the claim pack');
select throws_ok($$insert into public.claim_documents (household_id, claim_id, document_id, role)
                   values ((select v from ids where k='h1'), (select v from ids where k='claim'), (select v from ids where k='doc_bo'), 'other')$$,
                 '23514', null, 'another pet’s document cannot go into the claim pack');
update public.insurance_claims set status = 'submitted' where id = (select v from ids where k='claim');
select ok((select status_updated_at is not null from public.insurance_claims where id = (select v from ids where k='claim')), 'a status change is timestamped');
select tests.login_as((select v from ids where k='fam'));
select is((select count(*)::int from public.insurance_claims), 1, 'a family member with "view insurance" sees the claim');
select is((select count(*)::int from public.claim_documents), 1, '…and its documents');
select tests.login_as((select v from ids where k='care'));
select is((select count(*)::int from public.insurance_policies), 0, 'a caregiver without "view insurance" sees no policy');
select is((select count(*)::int from public.claim_documents), 0, '…and no claim documents');
select tests.login_as((select v from ids where k='bob'));
select throws_ok($$insert into public.insurance_claims (household_id, pet_id, policy_id, title)
                   values ((select v from ids where k='h2'), (select v from ids where k='bo'), (select v from ids where k='policy'), 'Bad')$$,
                 '23514', null, 'a claim cannot use another pet’s policy');

-- ── Vet estimates ───────────────────────────────────────────────────────────
select tests.login_as((select v from ids where k='fam'));
select lives_ok($$insert into public.vet_estimates (household_id, pet_id, doc_kind, clinic_name, total_cents)
                  values ((select v from ids where k='h1'), (select v from ids where k='rex'), 'estimate', 'Clinic A', 120000),
                         ((select v from ids where k='h1'), (select v from ids where k='rex'), 'estimate', 'Clinic B', 98000)$$,
                'a family member adds two estimates');
insert into ids select 'est_a', id from public.vet_estimates where clinic_name = 'Clinic A';
insert into ids select 'est_b', id from public.vet_estimates where clinic_name = 'Clinic B';
select lives_ok($$insert into public.vet_estimate_items (household_id, estimate_id, line_no, description_verbatim, category, amount_cents)
                  values ((select v from ids where k='h1'), (select v from ids where k='est_a'), 1, 'CBC w/ diff', 'diagnostics_lab', 8500)$$,
                '…with an item');
select throws_ok($$insert into public.vet_bill_analyses (household_id, estimate_id, method, prompt_version) values ((select v from ids where k='h1'), (select v from ids where k='est_a'), 'ai', 'x')$$,
                 '42501', null, 'explanations are written only by the server');
select throws_ok($$insert into public.estimate_comparisons (household_id, pet_id, title, estimate_ids)
                   values ((select v from ids where k='h1'), (select v from ids where k='rex'), 'Just one', array[(select v from ids where k='est_a')])$$,
                 '23514', null, 'a comparison needs at least two estimates');
select lives_ok($$insert into public.estimate_comparisons (household_id, pet_id, title, estimate_ids)
                  values ((select v from ids where k='h1'), (select v from ids where k='rex'), 'Dental quotes', array[(select v from ids where k='est_a'), (select v from ids where k='est_b')])$$,
                'two estimates for the same pet can be compared');
select tests.login_as((select v from ids where k='care'));
select is((select count(*)::int from public.vet_estimates), 0, 'a caregiver sees no estimates');
select is((select count(*)::int from public.vet_estimate_items), 0, '…and no estimate items');
select tests.login_as((select v from ids where k='bob'));
select lives_ok($$insert into public.vet_estimates (household_id, pet_id, doc_kind, clinic_name) values ((select v from ids where k='h2'), (select v from ids where k='bo'), 'estimate', 'Bo clinic')$$,
                'Bob adds his own estimate');
select throws_ok($$insert into public.estimate_comparisons (household_id, pet_id, title, estimate_ids)
                   values ((select v from ids where k='h2'), (select v from ids where k='bo'), 'Mixed',
                           array[(select id from public.vet_estimates where clinic_name = 'Bo clinic'), (select v from ids where k='est_a')])$$,
                 '23514', null, 'a comparison cannot include another household’s estimate');

-- ── Assistance directory ────────────────────────────────────────────────────
select tests.logout();
insert into public.financial_assistance_programs (slug, name, organization, program_type, description, website_url, coverage_scope, source_urls, status, last_verified_at)
values ('verified-one', 'Verified Fund', 'Org A', 'nonprofit_assistance', 'Helps with bills', 'https://example.org/a', 'national', '{https://example.org/a}', 'active', now()),
       ('candidate-one', 'Candidate Fund', 'Org B', 'nonprofit_assistance', 'Not checked yet', 'https://example.org/b', 'national', '{https://example.org/b}', 'unverified', null);
select throws_ok($$insert into public.financial_assistance_programs (slug, name, organization, program_type, description, website_url, coverage_scope, source_urls, status)
                   values ('bad', 'Bad', 'Org', 'other', 'x', 'https://example.org', 'national', '{https://example.org}', 'active')$$,
                 '23514', null, 'a listing cannot be shown without a verification date');
select throws_ok($$insert into public.financial_assistance_programs (slug, name, organization, program_type, description, website_url, coverage_scope, source_urls)
                   values ('nosrc', 'No source', 'Org', 'other', 'x', 'https://example.org', 'national', '{}')$$,
                 '23514', null, 'every listing needs at least one source link');
select tests.login_as((select v from ids where k='care'));
select is((select array_agg(name)::text from public.financial_assistance_programs), '{"Verified Fund"}', 'people only ever see verified listings');
select throws_ok($$insert into public.financial_assistance_programs (slug, name, organization, program_type, description, website_url, coverage_scope, source_urls)
                   values ('mine', 'Mine', 'Org', 'other', 'x', 'https://example.org', 'national', '{https://example.org}')$$,
                 '42501', null, 'nobody can add listings from the app');
select lives_ok($$insert into public.program_issue_reports (program_id, kind, note)
                  values ((select id from public.financial_assistance_programs where slug = 'verified-one'), 'outdated', 'Phone number changed')$$,
                'anyone signed in can report an outdated listing');
select throws_ok($$select count(*) from public.program_issue_reports$$, '42501', null, '…but reports are read only by the directory team');

-- ── Applications & forecasts ────────────────────────────────────────────────
select tests.login_as((select v from ids where k='care'));
select is((select count(*)::int from public.assistance_applications), 0, 'a caregiver doesn’t see assistance applications');
select tests.login_as((select v from ids where k='fam'));
select is((select count(*)::int from public.assistance_applications), 1, 'a family member with expense permission does');
select lives_ok($$insert into public.cost_forecasts (household_id, name) values ((select v from ids where k='h1'), 'Next year')$$,
                'a family member creates a household forecast');

-- ── Audit ───────────────────────────────────────────────────────────────────
select tests.logout();
select is((select (details ->> 'amount_cents')::bigint from public.audit_logs
            where action = 'expense.created' and household_id = (select v from ids where k='h1') order by created_at limit 1),
          12500::bigint, 'the audit trail records the expense amount');

select * from finish();
rollback;
