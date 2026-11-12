import postgres from 'postgres';
import { inject } from 'vitest';
import { PG_TYPES, setSqlForTests, type Sql } from '@/server/db';
import { setAuthVerifierForTests, type AuthContext } from '@/server/auth';
import { resetMemoryRateLimits } from '@/server/rate-limit';

let sql: Sql | null = null;

export function db(): Sql {
  if (!sql) {
    sql = postgres(inject('databaseUrl'), {
      max: 3,
      prepare: false,
      onnotice: () => {},
      types: PG_TYPES,
    }) as unknown as Sql;
    setSqlForTests(sql);
  }
  return sql;
}

/**
 * Test-only identity: requests carry `x-test-user: <uuid>`. The real verifier (Supabase JWT
 * signature check) is swapped out ONLY inside this test process.
 */
export function installFakeAuth() {
  setAuthVerifierForTests(async (req): Promise<AuthContext | null> => {
    const id = req?.headers.get('x-test-user');
    if (!id) return null;
    const [u] = await db()<{ email: string }[]>`select email from auth.users where id = ${id}`;
    if (!u) return null;
    const bearer = (req?.headers.get('authorization') ?? '').startsWith('Bearer ');
    return { userId: id, email: u.email, via: bearer ? 'bearer' : 'cookie' };
  });
  resetMemoryRateLimits();
}

export async function createUser(email: string, confirmed = true): Promise<string> {
  const [row] = await db()<{ id: string }[]>`
    insert into auth.users (email, email_confirmed_at, raw_user_meta_data)
    values (${email}, ${confirmed ? new Date() : null}, ${db().json({ full_name: email.split('@')[0] })})
    returning id`;
  return row!.id;
}

let n = 0;
export const uniqueEmail = (p = 'user') => `${p}${Date.now()}${n++}@example.com`;

type Handler = (
  req: Request,
  ctx?: { params?: Promise<Record<string, string>> },
) => Promise<Response>;

export async function call(
  handler: Handler,
  opts: {
    method?: string;
    user?: string;
    body?: unknown;
    origin?: string;
    bearer?: boolean;
    params?: Record<string, string>;
    raw?: string;
    ip?: string;
  } = {},
) {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    'x-forwarded-for': opts.ip ?? '10.0.0.1',
  };
  if (opts.user) headers['x-test-user'] = opts.user;
  if (opts.bearer) headers.authorization = 'Bearer test-token';
  if (opts.origin !== undefined) headers.origin = opts.origin;
  else headers.origin = 'http://localhost:3000';
  const method =
    opts.method ?? (opts.body !== undefined || opts.raw !== undefined ? 'POST' : 'GET');
  const req = new Request('http://localhost:3000/api/v1/test', {
    method,
    headers,
    body: opts.raw ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
  });
  const res = await handler(req, { params: Promise.resolve(opts.params ?? {}) });
  // Tests read arbitrary response shapes; strict typing here adds noise without safety.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const json = (await res.json().catch(() => null)) as any;
  return { status: res.status, json, headers: res.headers };
}
