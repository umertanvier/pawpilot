import 'server-only';
import postgres from 'postgres';
import { AppError } from '@pawpilot/shared';
import { databaseConfigured, env } from './env';

/**
 * Database access (decision D-025).
 *
 * The API talks to Postgres through Supabase's connection pooler. Every user request runs
 * inside a transaction that switches to the `authenticated` role and sets the caller's
 * verified JWT claims — exactly what Supabase's own REST layer does — so Row Level Security
 * applies to our server code too. Privileged work uses `withService` and is limited to an
 * allow-listed set of modules (see SECURITY_PLAN.md §3).
 */

export type Sql = postgres.Sql<Record<string, unknown>>;

/** Calendar dates stay plain 'YYYY-MM-DD' strings (never shifted by server time zones). */
export const PG_TYPES = {
  date: { to: 1082, from: [1082], serialize: (x: string) => x, parse: (x: string) => x },
};
export type Tx = postgres.TransactionSql<Record<string, unknown>>;

let client: Sql | null = null;

export function getSql(): Sql {
  if (client) return client;
  if (!databaseConfigured())
    throw new AppError('NOT_CONFIGURED', 'The database is not connected yet.');
  client = postgres<Record<string, postgres.PostgresType>>(env.databaseUrl, {
    max: 5,
    idle_timeout: 20,
    connect_timeout: 10,
    prepare: false, // required for Supabase's transaction pooler
    onnotice: () => {},
    types: PG_TYPES,
  });
  return client;
}

/** For tests: inject a client (e.g. local throwaway Postgres). */
export function setSqlForTests(sql: Sql | null) {
  client = sql;
}

export interface DbUser {
  userId: string;
  email?: string;
}

/** Run `fn` as the signed-in user, with RLS enforced. */
export async function withUser<T>(user: DbUser, fn: (tx: Tx) => Promise<T>): Promise<T> {
  const sql = getSql();
  const claims = JSON.stringify({ sub: user.userId, role: 'authenticated', email: user.email });
  return (await sql.begin(async (tx) => {
    await tx`select set_config('request.jwt.claims', ${claims}, true), set_config('role', 'authenticated', true)`;
    return fn(tx);
  })) as T;
}

/** Run `fn` with full database rights. Server-only, for allow-listed privileged operations. */
export async function withService<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  const sql = getSql();
  return (await sql.begin(async (tx) => fn(tx))) as T;
}

/** Translate Postgres errors raised by our policies/triggers into plain-English API errors. */
export function mapDbError(err: unknown): AppError | null {
  if (!err || typeof err !== 'object' || !('code' in err)) return null;
  const e = err as { code?: string; message?: string; hint?: string };
  const msg = e.message ?? '';
  if (msg.startsWith('PLAN_LIMIT:')) {
    const key = msg.slice('PLAN_LIMIT:'.length);
    return new AppError('PLAN_REQUIRED', e.hint ?? 'You have reached your plan limit.', {
      details: { limit: key },
    });
  }
  switch (msg) {
    case 'EMAIL_NOT_VERIFIED':
      return new AppError('EMAIL_NOT_VERIFIED');
    case 'ALREADY_OWNS_HOUSEHOLD':
      return new AppError(
        'CONFLICT',
        'You already have a household. You can rename it in Settings.',
      );
    case 'ACCOUNT_DEACTIVATED':
      return new AppError('FORBIDDEN', 'This account is scheduled for deletion.');
    case 'INVALID_TIMEZONE':
      return new AppError('VALIDATION_FAILED', undefined, {
        fields: { timezone: 'Please choose a valid time zone.' },
      });
  }
  switch (e.code) {
    case '42501': // RLS / privilege denial — don't reveal whether the record exists
      return new AppError('NOT_FOUND');
    case '23505':
      return new AppError('CONFLICT', 'That already exists.');
    case '23514':
      // Our own trigger messages are written for people; Postgres's check-constraint ones aren't.
      if (msg && !/violates|constraint/i.test(msg)) return new AppError('VALIDATION_FAILED', msg);
      return new AppError('VALIDATION_FAILED');
    case '22023':
    case '22P02':
      return new AppError('VALIDATION_FAILED');
    case '23503':
      return new AppError('NOT_FOUND');
  }
  return null;
}
