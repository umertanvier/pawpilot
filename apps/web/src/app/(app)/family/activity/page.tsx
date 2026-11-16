import type { Metadata } from 'next';
import { Suspense } from 'react';
import { activityQuerySchema } from '@pawpilot/shared';
import { ActivityFeed } from '@/components/family/activity-feed';
import { activityFeed } from '@/server/services/household-reports';
import { listMembers } from '@/server/services/members';
import { listPets } from '@/server/services/pets';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'Activity' };

export default async function FamilyActivityPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { auth, me } = await requirePageUser();
  const household = me.households[0]!;
  const sp = await searchParams;
  const parsed = activityQuerySchema.safeParse({
    petId: sp.petId || undefined,
    actorId: sp.actorId || undefined,
    action: sp.action || undefined,
    from: sp.from || undefined,
    to: sp.to || undefined,
  });
  const q = parsed.success ? parsed.data : activityQuerySchema.parse({});
  const [feed, members, pets] = await Promise.all([
    activityFeed(auth, household.id, q),
    listMembers(auth, household.id),
    listPets(auth),
  ]);
  return (
    <Suspense>
      <ActivityFeed
        householdId={household.id}
        timezone={household.timezone}
        initial={feed}
        query={q}
        members={members.map((m) => ({ id: m.userId, name: m.name }))}
        pets={pets.map((p) => ({ id: p.id, name: p.name }))}
      />
    </Suspense>
  );
}
