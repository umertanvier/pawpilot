import type { Metadata } from 'next';
import { PLANS } from '@pawpilot/shared';
import { SitterPanel } from '@/components/family/sitter-panel';
import { listMembers } from '@/server/services/members';
import { listPets } from '@/server/services/pets';
import { listSitterAccess } from '@/server/services/sitter';
import { listTasks } from '@/server/services/tasks';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'Sitter Mode' };

export default async function FamilySitterPage() {
  const { auth, me } = await requirePageUser();
  const household = me.households[0]!;
  const [access, members, pets, tasks] = await Promise.all([
    listSitterAccess(auth, household.id),
    listMembers(auth, household.id),
    listPets(auth),
    listTasks(auth, { householdId: household.id, includeInactive: true }),
  ]);
  return (
    <SitterPanel
      householdId={household.id}
      role={household.role}
      timezone={household.timezone}
      planAllows={PLANS[household.plan].features.sitterMode}
      coordination={PLANS[household.plan].features.caregiverCoordination}
      access={access}
      members={members.map((m) => ({ id: m.id, name: m.name, role: m.role, isYou: m.isYou }))}
      pets={pets.map((p) => ({ id: p.id, name: p.name, canEdit: p.permissions.editRecords }))}
      sitterTasks={tasks.filter((t) => t.sitterAccessId)}
    />
  );
}
