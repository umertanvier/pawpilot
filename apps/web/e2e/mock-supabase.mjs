/**
 * TEST DOUBLE for Supabase Auth + Storage, used ONLY by the end-to-end test suite.
 *
 * Why: the real Supabase stack needs Docker, which isn't available everywhere tests run.
 * This small server speaks the same HTTP API that supabase-js calls, signs real ES256 JWTs
 * (verified by our app through the published JWKS exactly as in production), stores users
 * in the same local Postgres `auth.users` table, and keeps uploaded files in memory.
 * It is never deployed and is not imported by application code.
 *
 * Test helpers (not part of Supabase): GET /__test/emails?to=<email> returns the emails
 * "sent" to that address, including the token hash the app's /auth/confirm link needs.
 */
import { createHash, generateKeyPairSync, randomBytes, randomUUID, sign } from 'node:crypto';
import { createServer } from 'node:http';
import postgres from 'postgres';

const PORT = Number(process.env.MOCK_SUPABASE_PORT ?? 54399);
const sql = postgres(process.env.DATABASE_URL, { max: 2, onnotice: () => {} });

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const KID = 'e2e-key-1';
const jwk = {
  ...publicKey.export({ format: 'jwk' }),
  kid: KID,
  alg: 'ES256',
  use: 'sig',
  key_ops: ['verify'],
};

const passwords = new Map(); // email -> password
const refreshTokens = new Map(); // token -> userId
const emails = new Map(); // email -> [{type, tokenHash, token}]
const tokenHashes = new Map(); // hash -> {email, type, newEmail?}
const files = new Map(); // bucket/path -> {bytes, type}

const b64u = (b) => Buffer.from(b).toString('base64url');
function jwt(user, method = 'password') {
  const now = Math.floor(Date.now() / 1000);
  const header = b64u(JSON.stringify({ alg: 'ES256', typ: 'JWT', kid: KID }));
  const payload = b64u(
    JSON.stringify({
      iss: `http://127.0.0.1:${PORT}/auth/v1`,
      sub: user.id,
      aud: 'authenticated',
      role: 'authenticated',
      email: user.email,
      exp: now + 3600,
      iat: now,
      aal: 'aal1',
      session_id: randomUUID(),
      amr: [{ method, timestamp: now }],
      app_metadata: { provider: 'email' },
      user_metadata: user.raw_user_meta_data ?? {},
    }),
  );
  const sig = sign('sha256', Buffer.from(`${header}.${payload}`), {
    key: privateKey,
    dsaEncoding: 'ieee-p1363',
  });
  return `${header}.${payload}.${b64u(sig)}`;
}
const userJson = (u) => ({
  id: u.id,
  aud: 'authenticated',
  role: 'authenticated',
  email: u.email,
  email_confirmed_at: u.email_confirmed_at,
  app_metadata: { provider: 'email', providers: ['email'] },
  user_metadata: u.raw_user_meta_data ?? {},
  created_at: u.created_at,
  updated_at: u.updated_at ?? u.created_at,
});
function session(u, method) {
  const refresh = b64u(randomBytes(24));
  refreshTokens.set(refresh, u.id);
  const access = jwt(u, method);
  return {
    access_token: access,
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    refresh_token: refresh,
    user: userJson(u),
  };
}
function sendEmail(to, type, extra = {}) {
  const token = String(Math.floor(100000 + Math.random() * 900000));
  const tokenHash = createHash('sha256').update(randomBytes(16)).digest('hex');
  tokenHashes.set(tokenHash, { email: to, type, token, ...extra });
  const list = emails.get(to) ?? [];
  list.push({ type, tokenHash, token, at: Date.now() });
  emails.set(to, list);
}
const findUser = async (email) =>
  (await sql`select * from auth.users where lower(email) = lower(${email})`)[0];
const userById = async (id) => (await sql`select * from auth.users where id = ${id}`)[0];
function bearerUser(req) {
  const h = req.headers.authorization ?? '';
  const t = h.startsWith('Bearer ') ? h.slice(7) : '';
  const parts = t.split('.');
  if (parts.length !== 3) return null;
  try {
    return JSON.parse(Buffer.from(parts[1], 'base64url').toString()).sub;
  } catch {
    return null;
  }
}

async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return Buffer.concat(chunks);
}
function send(res, status, body, headers = {}) {
  if (body instanceof Uint8Array) {
    res.writeHead(status, headers);
    return res.end(body);
  }
  res.writeHead(status, {
    'content-type': 'application/json',
    'access-control-allow-origin': '*',
    ...headers,
  });
  res.end(body === undefined ? '' : JSON.stringify(body));
}
const authError = (res, status, code, msg) =>
  send(res, status, { code: status, error_code: code, msg });

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
    const p = url.pathname;
    if (req.method === 'OPTIONS')
      return send(res, 204, undefined, {
        'access-control-allow-headers': '*',
        'access-control-allow-methods': '*',
      });

    // ── Auth ──────────────────────────────────────────────────────────────
    if (p === '/auth/v1/.well-known/jwks.json') return send(res, 200, { keys: [jwk] });
    if (p === '/auth/v1/signup' && req.method === 'POST') {
      const b = JSON.parse((await readBody(req)).toString());
      if (String(b.password ?? '').length < 10)
        return authError(res, 422, 'weak_password', 'Password should be at least 10 characters.');
      let u = await findUser(b.email);
      if (!u) {
        [u] =
          await sql`insert into auth.users (email, raw_user_meta_data) values (${b.email}, ${sql.json(b.data ?? {})}) returning *`;
        passwords.set(b.email.toLowerCase(), b.password);
        sendEmail(b.email.toLowerCase(), 'signup');
      }
      return send(res, 200, userJson(u)); // same response for existing accounts (no enumeration)
    }
    if (p === '/auth/v1/token' && req.method === 'POST') {
      const grant = url.searchParams.get('grant_type');
      const b = JSON.parse((await readBody(req)).toString());
      if (grant === 'password') {
        const u = await findUser(b.email ?? '');
        if (!u || passwords.get(u.email.toLowerCase()) !== b.password)
          return authError(res, 400, 'invalid_credentials', 'Invalid login credentials');
        if (!u.email_confirmed_at)
          return authError(res, 400, 'email_not_confirmed', 'Email not confirmed');
        return send(res, 200, session(u, 'password'));
      }
      if (grant === 'refresh_token') {
        const id = refreshTokens.get(b.refresh_token);
        if (!id) return authError(res, 400, 'refresh_token_not_found', 'Invalid Refresh Token');
        refreshTokens.delete(b.refresh_token);
        return send(res, 200, session(await userById(id), 'password'));
      }
      return authError(res, 400, 'unsupported_grant_type', 'unsupported');
    }
    // Supabase's standard email templates link here; it verifies and redirects back with the
    // session after "#" (implicit flow), or with an error after "#".
    if (p === '/auth/v1/verify' && req.method === 'GET') {
      const to = url.searchParams.get('redirect_to') ?? '';
      const hash = url.searchParams.get('token') ?? '';
      const rec = tokenHashes.get(hash);
      if (!rec) {
        res.writeHead(303, {
          location: `${to}#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired`,
        });
        return res.end();
      }
      tokenHashes.delete(hash);
      let u = await findUser(rec.email);
      if (rec.type === 'signup')
        [u] =
          await sql`update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()) where id = ${u.id} returning *`;
      const s = session(u, 'otp');
      const frag = new URLSearchParams({
        access_token: s.access_token,
        refresh_token: s.refresh_token,
        expires_in: String(s.expires_in),
        expires_at: String(s.expires_at),
        token_type: 'bearer',
        type: rec.type,
      });
      res.writeHead(303, { location: `${to}#${frag}` });
      return res.end();
    }
    if (p === '/auth/v1/verify' && req.method === 'POST') {
      const b = JSON.parse((await readBody(req)).toString());
      let rec = b.token_hash ? tokenHashes.get(b.token_hash) : null;
      if (!rec && b.token && b.email) {
        for (const [h, r] of tokenHashes)
          if (r.email === b.email.toLowerCase() && r.token === b.token) {
            rec = r;
            tokenHashes.delete(h);
            break;
          }
      } else if (rec) tokenHashes.delete(b.token_hash);
      if (!rec) return authError(res, 403, 'otp_expired', 'Token has expired or is invalid');
      let u = await findUser(rec.email);
      if (rec.type === 'signup' || rec.type === 'email') {
        [u] =
          await sql`update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()) where id = ${u.id} returning *`;
      }
      if (rec.type === 'email_change') {
        [u] =
          await sql`update auth.users set email = ${rec.newEmail} where id = ${u.id} returning *`;
        passwords.set(rec.newEmail, passwords.get(rec.email));
      }
      return send(res, 200, session(u, rec.type === 'recovery' ? 'otp' : 'otp'));
    }
    if (p === '/auth/v1/recover' && req.method === 'POST') {
      const b = JSON.parse((await readBody(req)).toString());
      if (await findUser(b.email)) sendEmail(b.email.toLowerCase(), 'recovery');
      return send(res, 200, {});
    }
    if (p === '/auth/v1/resend' && req.method === 'POST') {
      const b = JSON.parse((await readBody(req)).toString());
      const u = await findUser(b.email);
      if (u && !u.email_confirmed_at) sendEmail(b.email.toLowerCase(), 'signup');
      return send(res, 200, {});
    }
    if (p === '/auth/v1/otp' && req.method === 'POST') {
      const b = JSON.parse((await readBody(req)).toString());
      if (await findUser(b.email)) sendEmail(b.email.toLowerCase(), 'email');
      return send(res, 200, {});
    }
    if (p === '/auth/v1/user') {
      const id = bearerUser(req);
      const u = id ? await userById(id) : null;
      if (!u) return authError(res, 401, 'bad_jwt', 'invalid JWT');
      if (req.method === 'PUT') {
        const b = JSON.parse((await readBody(req)).toString());
        if (b.password) {
          if (passwords.get(u.email.toLowerCase()) === b.password)
            return authError(res, 422, 'same_password', 'New password should be different');
          passwords.set(u.email.toLowerCase(), b.password);
        }
        if (b.email)
          sendEmail(u.email.toLowerCase(), 'email_change', { newEmail: b.email.toLowerCase() });
      }
      return send(res, 200, userJson(u));
    }
    if (p === '/auth/v1/logout') return send(res, 204);

    // ── Storage (in memory) ───────────────────────────────────────────────
    const m = p.match(/^\/storage\/v1\/object\/([^/]+)\/(.+)$/);
    if (m && req.method === 'POST') {
      files.set(`${m[1]}/${decodeURIComponent(m[2])}`, {
        bytes: await readBody(req),
        type: req.headers['content-type'],
      });
      return send(res, 200, { Key: `${m[1]}/${m[2]}`, Id: randomUUID() });
    }
    if (m && req.method === 'GET') {
      const f = files.get(`${m[1]}/${decodeURIComponent(m[2])}`);
      if (!f)
        return send(res, 400, {
          statusCode: '404',
          error: 'not_found',
          message: 'Object not found',
        });
      return send(res, 200, f.bytes, { 'content-type': f.type ?? 'application/octet-stream' });
    }
    const rm = p.match(/^\/storage\/v1\/object\/([^/]+)$/);
    if (rm && req.method === 'DELETE') {
      const b = JSON.parse((await readBody(req)).toString());
      for (const k of b.prefixes ?? []) files.delete(`${rm[1]}/${k}`);
      return send(res, 200, []);
    }

    // ── Test-only helpers ─────────────────────────────────────────────────
    if (p === '/__test/emails')
      return send(res, 200, emails.get((url.searchParams.get('to') ?? '').toLowerCase()) ?? []);
    if (p === '/__test/files') return send(res, 200, [...files.keys()]);

    return send(res, 404, { message: `mock: no route ${req.method} ${p}` });
  } catch (e) {
    console.error('[mock-supabase]', e);
    send(res, 500, { message: String(e) });
  }
}).listen(PORT, '127.0.0.1', () => console.log(`[mock-supabase] listening on ${PORT}`));
