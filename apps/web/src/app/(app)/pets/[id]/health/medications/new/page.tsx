import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { MedicationForm } from '@/components/health/medication-form';
import { householdTimezone } from '@/server/services/calendar';
import { listContacts } from '@/server/services/contacts';
import { listDocuments } from '@/server/services/documents';
import { requirePagePet } from '@/server/session';
import { todayIn } from '@pawpilot/shared';

export const metadata: Metadata = { title: 'Add medication' };

export default async function NewMedicationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { auth, pet } = await requirePagePet(id);
  if (!pet.permissions.editRecords) notFound();
  const [hh, contacts, docs] = await Promise.all([
    householdTimezone(auth, pet.householdId),
    listContacts(auth),
    pet.permissions.viewDocuments
      ? listDocuments(auth, { petId: pet.id, sort: 'document_date', page: 1, pageSize: 50 })
      : Promise.resolve({
          data: [] as { id: string; title: string; documentDate: string | null }[],
        }),
  ]);
  const documents = docs.data.map((d) => ({ id: d.id, title: d.title, date: d.documentDate }));
  return (
    <div className="flex flex-col gap-6">
      <Link
        href={`/pets/${pet.id}/health?tab=medications`}
        className="text-[15px] font-semibold text-primary-strong"
      >
        ← {pet.name}’s medications
      </Link>
      <h1 className="text-[30px] font-extrabold tracking-tight text-ink">
        Add a medication for {pet.name}
      </h1>
      <MedicationForm
        petId={pet.id}
        petName={pet.name}
        today={todayIn(hh.timezone)}
        contacts={contacts}
        documents={documents}
      />
    </div>
  );
}
