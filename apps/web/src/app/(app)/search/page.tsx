import type { Metadata } from 'next';
import { PLANS } from '@pawpilot/shared';
import { SearchPanel } from '@/components/reports/search-panel';
import { PageHeader } from '@/components/ui/card';
import { listPets } from '@/server/services/pets';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'Search' };

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { auth, me } = await requirePageUser();
  const { q } = await searchParams;
  const pets = await listPets(auth);
  const household = me.households[0];
  const natural = household ? PLANS[household.plan].features.naturalLanguageSearch : false;
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Search"
        description="Find anything you can see in PawPilot — documents, records, medications, appointments, expenses and more."
      />
      <SearchPanel
        pets={pets.map((p) => ({ id: p.id, name: p.name }))}
        naturalAllowed={natural}
        isOwner={household?.role === 'owner'}
        initialQuery={q?.slice(0, 200) ?? ''}
      />
    </div>
  );
}
