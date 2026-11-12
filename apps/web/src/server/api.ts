import 'server-only';
import { NextResponse } from 'next/server';
import { ZodError, z, type ZodType } from 'zod';
import { AppError, fieldErrors } from '@pawpilot/shared';
import { getAuth, type AuthContext } from './auth';
import { mapDbError } from './db';
import { env } from './env';
import { checkRateLimit, clientIp, type LimitName } from './rate-limit';

/**
 * Wrapper for every /api/v1 route handler: request id, auth, CSRF check, rate limit,
 * JSON body parsing with a size cap, and one consistent error format (API_SPEC.md §1.4).
 */

const MAX_JSON_BYTES = 64 * 1024;

interface Options<B> {
  auth?: 'required' | 'optional' | 'none';
  body?: ZodType<B>;
  rateLimit?: { name: LimitName; by: 'ip' | 'user' };
}

interface HandlerArgs<B> {
  req: Request;
  auth: AuthContext | null;
  body: B;
  requestId: string;
  params: Record<string, string>;
}

type RouteContext = { params?: Promise<Record<string, string>> };

export function apiRoute<B = undefined>(
  opts: Options<B>,
  handler: (args: HandlerArgs<B>) => Promise<Response | unknown>,
) {
  return async (req: Request, routeCtx?: RouteContext): Promise<Response> => {
    const requestId = `req_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    try {
      const isMutation = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
      const hasBearer = (req.headers.get('authorization') ?? '')
        .toLowerCase()
        .startsWith('bearer ');
      if (isMutation && !hasBearer) assertSameOrigin(req);

      let auth: AuthContext | null = null;
      if (opts.auth === 'optional') {
        // Optional sign-in must never block a public action (e.g. contacting support).
        auth = await getAuth(req).catch((e) => {
          if (e instanceof AppError && e.code === 'NOT_CONFIGURED') return null;
          throw e;
        });
      } else if (opts.auth === 'required') {
        auth = await getAuth(req);
      }
      if (opts.auth === 'required' && !auth) throw new AppError('UNAUTHENTICATED');

      if (opts.rateLimit) {
        const key = opts.rateLimit.by === 'user' && auth ? auth.userId : clientIp(req);
        await checkRateLimit(opts.rateLimit.name, key);
      }

      let body = undefined as B;
      if (opts.body) {
        const raw = await readJson(req);
        body = opts.body.parse(raw);
      }
      const params = (await routeCtx?.params) ?? {};
      const result = await handler({ req, auth, body, requestId, params });
      if (result instanceof Response) {
        result.headers.set('x-request-id', requestId);
        return result;
      }
      return NextResponse.json(result ?? { ok: true }, { headers: { 'x-request-id': requestId } });
    } catch (err) {
      return errorResponse(err, requestId);
    }
  };
}

export function errorResponse(err: unknown, requestId: string): Response {
  let appErr: AppError;
  if (err instanceof AppError) appErr = err;
  else if (err instanceof ZodError)
    appErr = new AppError('VALIDATION_FAILED', undefined, { fields: fieldErrors(err) });
  else appErr = mapDbError(err) ?? new AppError('INTERNAL');

  if (appErr.code === 'INTERNAL') {
    // Log the error type only — never request bodies or secrets.
    console.error(
      `[api] ${requestId} internal error:`,
      err instanceof Error ? err.name + ': ' + err.message : 'unknown',
    );
  }
  const headers: Record<string, string> = { 'x-request-id': requestId };
  const retry = appErr.details?.retryAfterSec;
  if (typeof retry === 'number') headers['retry-after'] = String(retry);
  return NextResponse.json(appErr.toBody(requestId), { status: appErr.status, headers });
}

async function readJson(req: Request): Promise<unknown> {
  const len = Number(req.headers.get('content-length') ?? '0');
  if (len > MAX_JSON_BYTES) throw new AppError('PAYLOAD_TOO_LARGE', 'That request is too large.');
  const text = await req.text();
  if (text.length > MAX_JSON_BYTES)
    throw new AppError('PAYLOAD_TOO_LARGE', 'That request is too large.');
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new AppError('VALIDATION_FAILED', 'The request was not valid JSON.');
  }
}

/** Cookie-authenticated mutations must come from our own site (CSRF protection). */
function assertSameOrigin(req: Request) {
  const origin = req.headers.get('origin');
  if (!origin) return; // non-browser clients (no cookies sent cross-site without Origin in modern browsers)
  const allowed = new Set<string>([new URL(env.appBaseUrl).origin]);
  const host = req.headers.get('host');
  if (host) {
    allowed.add(`https://${host}`);
    allowed.add(`http://${host}`);
  }
  if (!allowed.has(origin))
    throw new AppError('FORBIDDEN', 'This request came from another website and was blocked.');
}

/** Validate a route `:id` as a UUID; anything else is simply "not found". */
export function parseId(raw: string | undefined): string {
  const r = z.uuid().safeParse(raw);
  if (!r.success) throw new AppError('NOT_FOUND');
  return r.data;
}
