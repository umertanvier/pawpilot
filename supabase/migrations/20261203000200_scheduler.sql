-- Deployment: the once-a-minute call that sends reminders, reads documents and ends sitter
-- visits. On Supabase it runs inside the database (pg_cron + pg_net) and calls the website's
-- /api/internal/jobs with the CRON_SECRET. The address and the secret are kept in Supabase Vault,
-- never in this file:
--
--   select vault.create_secret('https://YOUR-SITE/api/internal/jobs', 'pawpilot_jobs_url');
--   select vault.create_secret('THE-SAME-VALUE-AS-CRON_SECRET', 'pawpilot_cron_secret');
--
-- Until both exist the job does nothing. On a plain PostgreSQL (tests, local) this migration
-- only creates the function and skips the schedule.

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net with schema extensions;
  end if;
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
  end if;
end;
$$;

create or replace function public.pp_call_jobs()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  if to_regclass('vault.decrypted_secrets') is null or to_regnamespace('net') is null then
    return 'skipped: vault or pg_net not available';
  end if;
  execute $q$select decrypted_secret from vault.decrypted_secrets where name = 'pawpilot_jobs_url' limit 1$q$ into v_url;
  execute $q$select decrypted_secret from vault.decrypted_secrets where name = 'pawpilot_cron_secret' limit 1$q$ into v_secret;
  if v_url is null or v_secret is null or v_url !~ '^https?://' then
    return 'skipped: add pawpilot_jobs_url and pawpilot_cron_secret to Vault';
  end if;
  execute 'select net.http_post(url := $1, body := ''{}''::jsonb, headers := $2, timeout_milliseconds := 55000)'
    using v_url, jsonb_build_object('Authorization', 'Bearer ' || v_secret, 'Content-Type', 'application/json');
  return 'called';
end;
$$;
revoke all on function public.pp_call_jobs() from public, anon, authenticated;

do $$
begin
  if to_regnamespace('cron') is not null then
    perform cron.unschedule(jobid) from cron.job where jobname = 'pawpilot-jobs';
    perform cron.schedule('pawpilot-jobs', '* * * * *', 'select public.pp_call_jobs()');
  end if;
end;
$$;
