import type { Metadata } from 'next';
import Link from 'next/link';
import { DocumentDetail } from '@/components/docs/document-detail';
import { Alert } from '@/components/ui/alert';
import { listPets } from '@/server/services/pets';
import { requirePageDocument } from '@/server/session';

export const metadata: Metadata = { title: 'Document' };

export default async function DocumentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ reviewed?: string; resolved?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const { auth, doc } = await requirePageDocument(id);
  const pets = await listPets(auth);
  return (
    <>
      <Link
        href="/inbox"
        className="mb-4 inline-block text-[15px] font-semibold text-primary-strong hover:underline"
      >
        ← Care Inbox
      </Link>
      {sp.reviewed && (
        <div className="mb-4">
          <Alert tone="success" title="Review saved.">
            Only the details you confirmed or fixed were saved.
          </Alert>
        </div>
      )}
      {sp.resolved && (
        <div className="mb-4">
          <Alert tone="success">Duplicate check done.</Alert>
        </div>
      )}
      <DocumentDetail
        initial={doc}
        pets={pets.map((p) => ({ id: p.id, name: p.name, manage: p.permissions.manageDocuments }))}
      />
    </>
  );
}
