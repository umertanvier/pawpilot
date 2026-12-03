import { apiRoute } from '@/server/api';
import { databaseConfigured, env, supabaseConfigured } from '@/server/env';
import { getSql } from '@/server/db';

export const dynamic = 'force-dynamic';

/**
 * Liveness + configuration check (no secrets revealed). After a deployment every value should
 * read "ok" / "configured". `schema` looks for the newest migration's function, so it says
 * "outdated" until the "Deploy database" workflow has applied every migration.
 */
export const GET = apiRoute({ auth: 'none' }, async () => {
  let database: 'ok' | 'not_configured' | 'unreachable' = 'not_configured';
  let schema: 'ok' | 'outdated' | 'unknown' = 'unknown';
  if (databaseConfigured()) {
    try {
      const [row] = await getSql()<
        { latest: boolean }[]
      >`select to_regprocedure('public.pp_call_jobs()') is not null as latest`;
      database = 'ok';
      schema = row?.latest ? 'ok' : 'outdated';
    } catch {
      database = 'unreachable';
    }
  }
  return {
    ok: true,
    auth: supabaseConfigured() ? 'configured' : 'not_configured',
    database,
    schema,
    jobs: env.cronSecret.length >= 16 ? 'configured' : 'not_configured',
  };
});
