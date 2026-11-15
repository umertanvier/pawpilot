import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PLANS } from '@pawpilot/shared';
import { TasksPanel } from '@/components/family/tasks-panel';
import { responsibilityMatrix } from '@/server/services/household-reports';
import { listMembers } from '@/server/services/members';
import { listPets } from '@/server/services/pets';
import { listTasks } from '@/server/services/tasks';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'Care tasks' };

export default async function FamilyTasksPage() {
  const { auth, me } = await requirePageUser();
  const household = me.households[0]!;
  const [tasks, members, pets, matrix] = await Promise.all([
    listTasks(auth, { householdId: household.id, includeInactive: true }),
    listMembers(auth, household.id),
    listPets(auth),
    responsibilityMatrix(auth, household.id),
  ]);
  return (
    <Suspense>
      <TasksPanel
        householdId={household.id}
        role={household.role}
        timezone={household.timezone}
        coordination={PLANS[household.plan].features.caregiverCoordination}
        tasks={tasks}
        members={members.map((m) => ({ id: m.id, name: m.name, role: m.role, isYou: m.isYou }))}
        pets={pets.map((p) => ({ id: p.id, name: p.name, canEdit: p.permissions.editRecords }))}
        matrix={matrix}
      />
    </Suspense>
  );
}
