import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { todayIn } from '@pawpilot/shared';
import { PetForm } from '@/components/pets/pet-form';
import { PageHeader } from '@/components/ui/card';
import { listContacts } from '@/server/services/contacts';
import { requirePagePet } from '@/server/session';

export const metadata: Metadata = { title: 'Edit pet' };

export default async function EditPetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { auth, me, pet } = await requirePagePet(id);
  if (!pet.permissions.editRecords) redirect(`/pets/${id}`);
  const contacts = await listContacts(auth);
  return (
    <div className="max-w-3xl">
      <PageHeader title={`Edit ${pet.name}`} />
      <PetForm
        pet={pet}
        contacts={contacts}
        weightUnit={me.weightUnit}
        maxDate={todayIn(me.timezone)}
      />
    </div>
  );
}
