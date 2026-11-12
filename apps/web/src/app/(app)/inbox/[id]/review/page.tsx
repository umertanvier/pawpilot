import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ReviewForm } from '@/components/docs/review-form';
import { PageHeader } from '@/components/ui/card';
import { listContacts } from '@/server/services/contacts';
import { getPet } from '@/server/services/pets';
import { requirePageDocument } from '@/server/session';

export const metadata: Metadata = { title: 'Review document' };

export default async function ReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { auth, doc } = await requirePageDocument(id);
  if (doc.status !== 'review_required' || !doc.extraction || !doc.permissions.manage)
    redirect(`/inbox/${id}`);
  const [contacts, pet] = await Promise.all([listContacts(auth), getPet(auth, doc.petId)]);
  return (
    <>
      <Link
        href={`/inbox/${id}`}
        className="mb-4 inline-block text-[15px] font-semibold text-primary-strong hover:underline"
      >
        ← Back to document
      </Link>
      <PageHeader
        title={`Review “${doc.title}”`}
        description="Compare each detail with the document. Mark it correct, fix it, or remove it."
      />
      <ReviewForm
        doc={doc}
        contacts={contacts.filter((c) => c.kind === 'vet_clinic' || c.kind === 'emergency_vet')}
        petName={pet.name}
        canEditPet={pet.permissions.editRecords}
      />
    </>
  );
}
