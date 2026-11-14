import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AppError, todayIn } from '@pawpilot/shared';
import { MedicationForm } from '@/components/health/medication-form';
import { householdTimezone } from '@/server/services/calendar';
import { listContacts } from '@/server/services/contacts';
import { listDocuments } from '@/server/services/documents';
import { getMedication } from '@/server/services/medications';
import { requirePagePet } from '@/server/session';

export const metadata: Metadata = { title: 'Edit medication' };

export default async function EditMedicationPage({
  params,
}: {
  params: Promise<{ id: string; medId: string }>;
}) {
  const { id, medId } = await params;
  const { auth, pet } = await requirePagePet(id);
  if (!/^[0-9a-f-]{36}$/i.test(medId)) notFound();
  const med = await getMedication(auth, medId).catch((e) => {
    if (e instanceof AppError && e.code === 'NOT_FOUND') notFound();
    throw e;
  });
  if (med.petId !== pet.id || !med.canEdit) notFound();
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
        href={`/pets/${pet.id}/health/medications/${med.id}`}
        className="text-[15px] font-semibold text-primary-strong"
      >
        ← {med.name}
      </Link>
      <h1 className="text-[30px] font-extrabold tracking-tight text-ink">Edit {med.name}</h1>
      <MedicationForm
        petId={pet.id}
        petName={pet.name}
        today={todayIn(hh.timezone)}
        contacts={contacts}
        documents={documents}
        med={med}
      />
    </div>
  );
}
