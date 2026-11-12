import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { documentHistory } from '@/server/services/documents';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'Upload history' };

export default async function HistoryPage() {
  const { auth, me } = await requirePageUser();
  const entries = await documentHistory(auth, 100);
  const fmt = new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: me.timezone,
  });
  return (
    <>
      <Link
        href="/inbox"
        className="mb-4 inline-block text-[15px] font-semibold text-primary-strong hover:underline"
      >
        ← Care Inbox
      </Link>
      <PageHeader
        title="Upload history"
        description="Who added, read, changed or deleted documents, and when."
      />
      {entries.length === 0 ? (
        <EmptyState title="Nothing yet">
          Uploads and changes to documents will be listed here.
        </EmptyState>
      ) : (
        <ol className="flex flex-col divide-y divide-line rounded-xl bg-surface shadow-card">
          {entries.map((e) => (
            <li
              key={e.id}
              className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 py-3 text-[15px]"
            >
              <span className="font-semibold text-ink">{e.action}</span>
              {e.documentId ? (
                <Link href={`/inbox/${e.documentId}`} className="text-primary-strong underline">
                  {e.documentTitle}
                </Link>
              ) : (
                <span className="text-ink">{e.documentTitle ?? 'a document'}</span>
              )}
              <span className="text-muted">by {e.actor}</span>
              <time className="ml-auto text-sm text-muted" dateTime={e.createdAt}>
                {fmt.format(new Date(e.createdAt))}
              </time>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
