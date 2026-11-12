import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AppError, formatBytes, formatDateUS, type DocumentDto } from '@pawpilot/shared';
import { DuplicateActions } from '@/components/docs/duplicate-actions';
import { PageViewer } from '@/components/docs/page-viewer';
import { PageHeader } from '@/components/ui/card';
import { getDocument } from '@/server/services/documents';
import { requirePageDocument } from '@/server/session';

export const metadata: Metadata = { title: 'Compare documents' };

const KIND: Record<string, string> = {
  exact_hash: 'The files are identical.',
  perceptual: 'The pictures look the same.',
  text_similar: 'The text is the same.',
  metadata: 'Same file name and size.',
};

function Facts({ d, label }: { d: DocumentDto; label: string }) {
  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-lg font-bold text-ink">
        {label}:{' '}
        <Link href={`/inbox/${d.id}`} className="text-primary-strong underline">
          {d.title}
        </Link>
      </h2>
      <p className="text-sm text-muted">
        Uploaded {formatDateUS(d.createdAt.slice(0, 10))}
        {d.uploadedBy ? ` by ${d.uploadedBy}` : ''} · {d.pageCount ?? 1} page(s) ·{' '}
        {formatBytes(d.sizeBytes)} · {d.petName}
      </p>
      <PageViewer docId={d.id} title={d.title} pageCount={d.pageCount ?? 1} compact />
    </div>
  );
}

export default async function ComparePage({
  params,
}: {
  params: Promise<{ id: string; dupId: string }>;
}) {
  const { id, dupId } = await params;
  const { auth, doc } = await requirePageDocument(id);
  const dup = doc.duplicates.find((d) => d.id === dupId);
  if (!dup) notFound();
  const other = await getDocument(auth, dup.other.id).catch((e) => {
    if (e instanceof AppError && e.code === 'NOT_FOUND') notFound();
    throw e;
  });
  return (
    <>
      <Link
        href={`/inbox/${id}`}
        className="mb-4 inline-block text-[15px] font-semibold text-primary-strong hover:underline"
      >
        ← Back to document
      </Link>
      <PageHeader
        title="Is this a duplicate?"
        description={`${KIND[dup.matchKind]} Nothing is deleted unless you choose.`}
      />
      {dup.resolution && (
        <p className="mb-4 text-[15px] text-muted">You already decided to keep both.</p>
      )}
      <div className="mb-6 grid gap-6 md:grid-cols-2">
        <Facts d={doc} label="New" />
        <Facts d={other} label="Already in your inbox" />
      </div>
      {doc.permissions.manage && (
        <DuplicateActions
          docId={doc.id}
          dupId={dup.id}
          newTitle={doc.title}
          oldTitle={other.title}
          oldId={other.id}
        />
      )}
    </>
  );
}
