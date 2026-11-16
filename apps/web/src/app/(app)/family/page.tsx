import type { Metadata } from 'next';
import { PLANS } from '@pawpilot/shared';
import { MembersPanel } from '@/components/family/members-panel';
import { listInvitations, listMembers } from '@/server/services/members';
import { listPets } from '@/server/services/pets';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'Family & Caregivers' };

export default async function FamilyPeoplePage() {
  const { auth, me } = await requirePageUser();
  const household = me.households[0]!;
  const isOwner = household.role === 'owner';
  const [members, invitations, pets] = await Promise.all([
    listMembers(auth, household.id),
    isOwner ? listInvitations(auth, household.id) : Promise.resolve([]),
    listPets(auth),
  ]);
  const plan = PLANS[household.plan];
  return (
    <MembersPanel
      householdId={household.id}
      role={household.role}
      plan={{
        code: plan.code,
        name: plan.name,
        maxMembers: plan.limits.maxMembers,
        sitterMode: plan.features.sitterMode,
      }}
      members={members}
      invitations={invitations}
      pets={pets.map((p) => ({ id: p.id, name: p.name }))}
    />
  );
}
