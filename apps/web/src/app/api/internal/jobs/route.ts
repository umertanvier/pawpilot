import { timingSafeEqual } from 'node:crypto';
import { AppError } from '@pawpilot/shared';
import { apiRoute } from '@/server/api';
import { env } from '@/server/env';
import { runJobs, sweepExpiredUploads } from '@/server/jobs/runner';
import { runNotificationCycle } from '@/server/notify/engine';
import { processSitterWindows } from '@/server/services/sitter';

export const maxDuration = 60;

/**
 * Scheduled background-work runner. A scheduler (Supabase pg_cron or Vercel Cron) calls this
 * every minute (reminders, notifications, document reading) with `Authorization: Bearer <CRON_SECRET>`. Without the right secret it answers
 * "not found" and does nothing.
 */
function authorized(req: Request): boolean {
  const given = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!env.cronSecret || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(env.cronSecret);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function run(req: Request) {
  if (!authorized(req)) throw new AppError('NOT_FOUND');
  const expiredUploads = await sweepExpiredUploads();
  // Reminders first: they are time-sensitive, document reading is not.
  const notifications = await runNotificationCycle();
  const sitters = await processSitterWindows();
  const processed = await runJobs({ timeBudgetMs: 40_000, worker: 'cron' });
  return { processed, expiredUploads, notifications, sitters };
}

export const GET = apiRoute({ auth: 'none' }, async ({ req }) => run(req));
export const POST = apiRoute({ auth: 'none' }, async ({ req }) => run(req));
