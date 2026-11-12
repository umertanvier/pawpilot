import { apiRoute } from '@/server/api';
import { databaseConfigured, supabaseConfigured } from '@/server/env';
import { getSql } from '@/server/db';

export const dynamic = 'force-dynamic';

/** Liveness + configuration check (no secrets revealed). */
export const GET = apiRoute({ auth: 'none' }, async () => {
  let database: 'ok' | 'not_configured' | 'unreachable' = 'not_configured';
  if (databaseConfigured()) {
    try {
      await getSql()`select 1`;
      database = 'ok';
    } catch {
      database = 'unreachable';
    }
  }
  return { ok: true, auth: supabaseConfigured() ? 'configured' : 'not_configured', database };
});
