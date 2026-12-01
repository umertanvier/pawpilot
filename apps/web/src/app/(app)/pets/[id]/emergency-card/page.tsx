import type { Metadata } from 'next';
import { CardEditor } from '@/components/reports/card-editor';
import { PetBackLink } from '@/components/reports/pet-subnav';
import { PageHeader } from '@/components/ui/card';
import { getCard } from '@/server/services/reports';
import { requirePagePet } from '@/server/session';

export const metadata: Metadata = { title: 'Emergency Pet Card' };

export default async function EmergencyCardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { auth, pet } = await requirePagePet(id);
  const card = await getCard(auth, pet.id);
  return (
    <div className="flex flex-col gap-4">
      <PetBackLink petId={pet.id} petName={pet.name} />
      <PageHeader
        title="Emergency Pet Card"
        description={`The essentials about ${pet.name} for a sitter, neighbor or emergency vet. Everyone who helps care for ${pet.name} can see it.`}
      />
      <CardEditor initial={card} />
    </div>
  );
}
