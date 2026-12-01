import type { Metadata } from 'next';
import { LostPetEditor } from '@/components/reports/lost-pet-editor';
import { PetBackLink } from '@/components/reports/pet-subnav';
import { PageHeader } from '@/components/ui/card';
import { getLostPack } from '@/server/services/reports';
import { requirePagePet } from '@/server/session';

export const metadata: Metadata = { title: 'Lost pet' };

export default async function LostPetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { auth, pet } = await requirePagePet(id);
  const pack = await getLostPack(auth, pet.id);
  return (
    <div className="flex flex-col gap-4">
      <PetBackLink petId={pet.id} petName={pet.name} />
      <PageHeader
        title={`If ${pet.name} is lost`}
        description="Make a flyer to print and a link to post online, with the contact details you choose."
      />
      <LostPetEditor initial={pack} timezone={pack.content.timezone ?? 'America/New_York'} />
    </div>
  );
}
