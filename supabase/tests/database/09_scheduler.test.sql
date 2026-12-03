-- Deployment: the once-a-minute jobs caller exists, only the database owner can run it, and
-- without Vault/pg_net (or without its two Vault secrets) it does nothing instead of failing.
begin;
\ir ../helpers.psql
select plan(5);

select has_function('public', 'pp_call_jobs', '{}'::name[], 'jobs caller exists');
select is(
  (select prosecdef from pg_proc where oid = 'public.pp_call_jobs()'::regprocedure),
  true, 'runs with the owner''s rights (it reads Vault)');
select ok(not has_function_privilege('authenticated', 'public.pp_call_jobs()', 'execute'),
  'signed-in users cannot trigger it');
select ok(not has_function_privilege('anon', 'public.pp_call_jobs()', 'execute'),
  'visitors cannot trigger it');
select matches(public.pp_call_jobs(), '^(skipped: |called$)',
  'without its Vault secrets it skips quietly');

select * from finish();
rollback;
