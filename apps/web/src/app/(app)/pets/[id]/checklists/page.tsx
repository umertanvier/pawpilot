import type { Metadata } from 'next';
import { ChecklistsPanel } from '@/components/reports/checklists-panel';
import { PetBackLink } from '@/components/reports/pet-subnav';
import { PageHeader } from '@/components/ui/card';
import { listChecklists } from '@/server/services/checklists';
import { requirePagePet } from '@/server/session';

export const metadata: Metadata = { title: 'Checklists' };

export default async function ChecklistsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { auth, me, pet } = await requirePagePet(id);
  const data = await listChecklists(auth, pet.id);
  return (
    <div className="flex flex-col gap-4">
      <PetBackLink petId={pet.id} petName={pet.name} />
      <PageHeader
        title="Life-stage checklists"
        description={`Things worth organizing for ${pet.name} at each stage of life — tick them off as a household.`}
      />
      <ChecklistsPanel
        petId={pet.id}
        petName={pet.name}
        initial={data}
        canTick={pet.permissions.completeTasks || pet.permissions.editRecords}
        today={new Intl.DateTimeFormat('en-CA', { timeZone: me.timezone }).format(new Date())}
      />
    </div>
  );
}
