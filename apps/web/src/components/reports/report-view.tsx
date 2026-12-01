import { FileText, Info } from 'lucide-react';
import { REPORT_KIND_LABEL, type ReportContent, type ReportDocumentRef } from '@pawpilot/shared';

const fmt = (iso: string, tz?: string) =>
  new Date(iso).toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: tz ?? 'America/New_York',
  });

/**
 * How a Phase 7 report reads everywhere it's shown — the editor preview, the signed-out share page
 * and print. The PDF is drawn from the same content on the server.
 */
export function ReportContentView({
  content,
  documentAction,
}: {
  content: ReportContent;
  /** Shown next to each attached document (e.g. a download button on a share page). */
  documentAction?: (d: ReportDocumentRef) => React.ReactNode;
}) {
  const lost = content.kind === 'lost_pet_pack';
  const emergency = content.kind === 'emergency_card';
  return (
    <article className="flex flex-col gap-6 text-[15px] leading-6 text-ink">
      <header
        className={
          lost
            ? 'flex flex-col items-center gap-4 text-center'
            : 'flex flex-col gap-4 sm:flex-row sm:items-center'
        }
      >
        {content.photo && (
          // eslint-disable-next-line @next/next/no-img-element -- a small embedded data URL, not a remote image
          <img
            src={content.photo}
            alt=""
            className={
              lost
                ? 'size-64 rounded-2xl object-cover sm:size-72'
                : 'size-24 shrink-0 rounded-2xl object-cover'
            }
          />
        )}
        <div>
          {emergency && (
            <p className="mb-1 inline-block rounded-full bg-danger px-3 py-0.5 text-sm font-bold text-white">
              Emergency pet card
            </p>
          )}
          <h2
            className={`font-extrabold tracking-tight ${lost ? 'text-[34px] leading-tight' : 'text-2xl'}`}
          >
            {emergency ? content.title.replace(/^Emergency card: /, '') : content.title}
          </h2>
          {content.subtitle && (
            <p className={lost ? 'text-lg font-semibold' : 'text-muted'}>{content.subtitle}</p>
          )}
          {!lost && (
            <p className="text-sm text-muted">
              {REPORT_KIND_LABEL[content.kind]} · prepared{' '}
              {fmt(content.generatedAt, content.timezone)}
              {content.lastUpdated &&
                ` · information last updated ${fmt(content.lastUpdated, content.timezone)}`}
            </p>
          )}
        </div>
      </header>
      {content.sections.map((s) =>
        lost && s.key === 'last_seen' ? null : (
          <section key={s.key} aria-labelledby={`rp-${s.key}`}>
            <h3
              id={`rp-${s.key}`}
              className={`mb-2 border-b pb-1 font-bold ${emergency ? 'border-danger/30 text-lg text-danger' : 'border-line text-lg'}`}
            >
              {s.label}
            </h3>
            {s.text && <p className="mb-2 whitespace-pre-wrap">{s.text}</p>}
            {s.items.length > 0 ? (
              <ul className="list-disc space-y-1 pl-5">
                {s.items.map((it, i) => (
                  <li key={i} className="whitespace-pre-wrap">
                    {it}
                  </li>
                ))}
              </ul>
            ) : (
              !s.text && <p className="text-muted">Nothing recorded yet.</p>
            )}
          </section>
        ),
      )}
      {content.documents.length > 0 && documentAction && (
        <section aria-labelledby="rp-docs">
          <h3 id="rp-docs" className="mb-2 border-b border-line pb-1 text-lg font-bold">
            Documents
          </h3>
          <ul className="divide-y divide-line">
            {content.documents.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="inline-flex items-center gap-2">
                  <FileText className="size-4 text-muted" aria-hidden /> {d.title}
                </span>
                {documentAction(d)}
              </li>
            ))}
          </ul>
        </section>
      )}
      {content.notice && (
        <p className="flex gap-2 rounded-lg bg-surface-muted px-4 py-3 text-sm text-muted">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden /> {content.notice}
        </p>
      )}
    </article>
  );
}
