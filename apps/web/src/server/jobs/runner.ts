import 'server-only';
import { after } from 'next/server';
import { withService } from '../db';
import { embedDocument, processDocument, type JobOutcome } from '../services/document-ai';
import { fileStore, type Bucket } from '../storage';

type Job = {
  id: string;
  kind: 'process_document' | 'embed_document' | 'cleanup_upload' | 'delete_files';
  payload: Record<string, unknown>;
  attempts: number;
  max_attempts: number;
};

async function handle(job: Job): Promise<JobOutcome> {
  switch (job.kind) {
    case 'process_document':
      return processDocument(
        job.payload as { documentId: string; userId?: string },
        job.attempts,
        job.max_attempts,
      );
    case 'embed_document':
      return embedDocument(job.payload as { documentId: string });
    case 'cleanup_upload':
      await fileStore().remove('upload-parts', (job.payload.paths as string[]) ?? []);
      return {};
    case 'delete_files':
      await fileStore().remove(job.payload.bucket as Bucket, (job.payload.paths as string[]) ?? []);
      return {};
  }
}

let running: Promise<number> | null = null;

/**
 * Run queued jobs until there are none left or the time budget is used up.
 * Only one runner per server process at a time; several servers share work safely because
 * jobs are claimed with row locks (FOR UPDATE SKIP LOCKED).
 */
export function runJobs(opts: { timeBudgetMs?: number; worker?: string } = {}): Promise<number> {
  if (running) return running;
  running = (async () => {
    const deadline = Date.now() + (opts.timeBudgetMs ?? 50_000);
    const worker = opts.worker ?? `web-${process.pid}`;
    let done = 0;
    while (Date.now() < deadline) {
      const jobs = await withService(
        (tx) =>
          tx<
            Job[]
          >`select id::text, kind, payload, attempts, max_attempts from public.pp_claim_jobs(${worker}, 3)`,
      );
      if (!jobs.length) break;
      for (const job of jobs) {
        try {
          const out = await handle(job);
          if (out.retryInSec && job.attempts < job.max_attempts + 5) {
            await withService(
              (
                tx,
              ) => tx`update public.jobs set status = 'queued', locked_at = null, locked_by = null,
                           run_after = now() + make_interval(secs => ${out.retryInSec!}) where id = ${job.id}`,
            );
          } else {
            await withService(
              (tx) =>
                tx`update public.jobs set status = 'succeeded', locked_at = null where id = ${job.id}`,
            );
          }
        } catch (e) {
          const last = job.attempts >= job.max_attempts;
          const msg =
            e instanceof Error ? `${e.name}: ${e.message}`.slice(0, 900) : 'unknown error';
          await withService(
            (tx) => tx`update public.jobs
                          set status = ${last ? 'failed' : 'queued'}, last_error = ${msg}, locked_at = null, locked_by = null,
                              run_after = now() + make_interval(secs => ${60 * 2 ** job.attempts})
                        where id = ${job.id}`,
          );
        }
        done++;
      }
    }
    return done;
  })().finally(() => {
    running = null;
  });
  return running;
}

/** Start queued work as soon as the current request has been answered. */
export function kickJobs() {
  try {
    after(() => runJobs({ timeBudgetMs: 55_000 }).then(() => undefined));
  } catch {
    // Not inside a request (tests, scripts): the scheduled runner picks the work up.
  }
}

/** Remove pieces of uploads that were started but never finished (after 24 hours). */
export async function sweepExpiredUploads(): Promise<number> {
  const stale = await withService(
    (tx) => tx<{ id: string; total_chunks: number }[]>`
      update public.document_upload_sessions set status = 'expired'
       where id in (select id from public.document_upload_sessions
                     where status = 'open' and expires_at < now() limit 100)
      returning id, total_chunks`,
  );
  for (const s of stale) {
    const paths = Array.from({ length: s.total_chunks }, (_, i) => `${s.id}/${i}`);
    await fileStore()
      .remove('upload-parts', paths)
      .catch(() => {
        // Retried by the next sweep's job queue entry.
        return withService(
          (tx) =>
            tx`insert into public.jobs (kind, payload, max_attempts) values ('cleanup_upload', ${tx.json({ paths } as never)}, 5)`,
        ).then(() => undefined);
      });
  }
  return stale.length;
}
