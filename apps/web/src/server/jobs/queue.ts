import 'server-only';
import { withService, type Tx } from '../db';

/**
 * Background work queue (D-040). Slow work — reading a document with AI, building search
 * vectors, removing files — is put on this queue and done after the user's request returns.
 * Jobs run right after the request (Next.js `after`) and are also picked up by a scheduled
 * runner every minute, so nothing is lost if a server stops mid-way.
 */
export type JobKind = 'process_document' | 'embed_document' | 'cleanup_upload' | 'delete_files';

export async function enqueueJob(
  kind: JobKind,
  payload: Record<string, unknown>,
  opts: {
    householdId?: string | null;
    dedupeKey?: string;
    delaySec?: number;
    maxAttempts?: number;
    tx?: Tx;
  } = {},
): Promise<void> {
  const run = (tx: Tx) => tx`
    insert into public.jobs (kind, household_id, payload, dedupe_key, run_after, max_attempts)
    values (${kind}, ${opts.householdId ?? null}, ${tx.json(payload as never)}, ${opts.dedupeKey ?? null},
            now() + make_interval(secs => ${opts.delaySec ?? 0}), ${opts.maxAttempts ?? 3})
    on conflict do nothing`;
  if (opts.tx) await run(opts.tx);
  else await withService(run);
}
