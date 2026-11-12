import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { PLANS, todayIn } from '@pawpilot/shared';
import { PetForm } from '@/components/pets/pet-form';
import { PageHeader } from '@/components/ui/card';
import { listContacts } from '@/server/services/contacts';
import { listPets } from '@/server/services/pets';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'Add a pet' };

export default async function NewPetPage() {
  const { auth, me } = await requirePageUser();
  const household = me.households[0]!;
  const [contacts, pets] = await Promise.all([listContacts(auth), listPets(auth)]);
  if (household.role !== 'owner' && household.role !== 'family') redirect('/pets');
  if (pets.length >= PLANS[household.plan].limits.maxPets) redirect('/pets');
  return (
    <div className="max-w-3xl">
      <PageHeader
        title="Add a pet"
        description="Only the name and species are needed now. Everything else can be added later."
      />
      <PetForm contacts={contacts} weightUnit={me.weightUnit} maxDate={todayIn(me.timezone)} />
    </div>
  );
}
