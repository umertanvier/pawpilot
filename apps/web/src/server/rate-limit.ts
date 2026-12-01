import 'server-only';
import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';
import { AppError } from '@pawpilot/shared';
import { env, isProduction } from './env';

/**
 * Rate limits (API_SPEC.md §1.6, SECURITY_PLAN.md §2).
 * Uses Upstash Redis when configured (shared across servers). Without it, an in-memory
 * limiter is used — fine for development and tests, but per-server only, so production
 * logs a warning until Upstash is set up.
 */
export const LIMITS = {
  signIn: { limit: 5, windowSec: 60 },
  signInPerEmail: { limit: 10, windowSec: 3600 },
  signUp: { limit: 5, windowSec: 3600 },
  passwordReset: { limit: 3, windowSec: 3600 },
  resendVerification: { limit: 3, windowSec: 3600 },
  reauth: { limit: 5, windowSec: 600 },
  support: { limit: 5, windowSec: 3600 },
  upload: { limit: 60, windowSec: 3600 },
  uploadChunk: { limit: 1200, windowSec: 3600 },
  aiRead: { limit: 30, windowSec: 3600 },
  assistant: { limit: 20, windowSec: 600 },
  invite: { limit: 20, windowSec: 3600 },
  share: { limit: 60, windowSec: 3600 },
  search: { limit: 60, windowSec: 60 },
  dataExport: { limit: 5, windowSec: 3600 },
  general: { limit: 300, windowSec: 60 },
} as const;

export type LimitName = keyof typeof LIMITS;

/** Testing aid only (e.g. end-to-end suites that sign up many users). Leave unset in real deployments. */
const MULTIPLIER = Math.max(1, Number(process.env.RATE_LIMIT_MULTIPLIER ?? 1) || 1);

const memory = new Map<string, { count: number; resetAt: number }>();
let warned = false;
let redis: Redis | null = null;
const upstashLimiters = new Map<LimitName, Ratelimit>();

function upstash(name: LimitName): Ratelimit | null {
  if (!env.upstashUrl || !env.upstashToken) return null;
  redis ??= new Redis({ url: env.upstashUrl, token: env.upstashToken });
  let rl = upstashLimiters.get(name);
  if (!rl) {
    const { windowSec } = LIMITS[name];
    const limit = LIMITS[name].limit * MULTIPLIER;
    rl = new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(limit, `${windowSec} s`),
      prefix: `pp:rl:${name}`,
    });
    upstashLimiters.set(name, rl);
  }
  return rl;
}

export async function checkRateLimit(name: LimitName, key: string): Promise<void> {
  const rl = upstash(name);
  if (rl) {
    const { success, reset } = await rl.limit(key);
    if (!success) throw rateLimited(Math.ceil((reset - Date.now()) / 1000));
    return;
  }
  if (isProduction && !warned) {
    warned = true;
    console.warn('[rate-limit] Upstash not configured — using per-instance memory limiter.');
  }
  const { windowSec } = LIMITS[name];
  const limit = LIMITS[name].limit * MULTIPLIER;
  const k = `${name}:${key}`;
  const now = Date.now();
  const entry = memory.get(k);
  if (!entry || entry.resetAt <= now) {
    memory.set(k, { count: 1, resetAt: now + windowSec * 1000 });
    return;
  }
  entry.count += 1;
  if (entry.count > limit) throw rateLimited(Math.ceil((entry.resetAt - now) / 1000));
}

function rateLimited(retryAfterSec: number) {
  return new AppError('RATE_LIMITED', undefined, {
    details: { retryAfterSec: Math.max(1, retryAfterSec) },
  });
}

/** Tests only. */
export function resetMemoryRateLimits() {
  memory.clear();
}

export function clientIp(req: Request): string {
  const fwd = req.headers.get('x-forwarded-for');
  return (fwd?.split(',')[0] ?? req.headers.get('x-real-ip') ?? 'unknown').trim();
}
