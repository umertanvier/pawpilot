import type { Metadata } from 'next';
import { HandoverPanel } from '@/components/family/handover-panel';
import { listReports } from '@/server/services/household-reports';
import { listPets } from '@/server/services/pets';
import { listSitterAccess } from '@/server/services/sitter';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'Handover reports' };

export default async function FamilyHandoverPage() {
  const { auth, me } = await requirePageUser();
  const household = me.households[0]!;
  const canManage = household.role === 'owner' || household.role === 'family';
  const [reports, pets, access] = await Promise.all([
    canManage ? listReports(auth, household.id) : Promise.resolve([]),
    listPets(auth),
    canManage ? listSitterAccess(auth, household.id) : Promise.resolve([]),
  ]);
  return (
    <HandoverPanel
      householdId={household.id}
      canManage={canManage}
      timezone={household.timezone}
      reports={reports}
      pets={pets.map((p) => ({ id: p.id, name: p.name }))}
      sitters={access
        .filter((a) => a.state === 'active' || a.state === 'upcoming')
        .map((a) => ({ id: a.id, label: `${a.memberName}${a.label ? ` · ${a.label}` : ''}` }))}
    />
  );
}
