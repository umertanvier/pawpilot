import type { Metadata } from 'next';
import { ApplicationsHome } from '@/components/vet-bills/applications';
import { moneyContext } from '@/server/money-page';
import { listApplications } from '@/server/services/assistance';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'Applications for help' };

export default async function ApplicationsPage() {
  const { auth, me } = await requirePageUser();
  const m = await moneyContext(auth, me);
  const applications = await listApplications(auth, m.household.id);
  return (
    <ApplicationsHome
      applications={applications}
      pets={m.walletPets.filter((p) => p.canManage).map((p) => ({ id: p.id, name: p.name }))}
    />
  );
}
