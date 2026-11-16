import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { SitterHome } from '@/components/family/sitter-home';
import { listSitterAccess, sitterOverview } from '@/server/services/sitter';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'Sitter Mode' };

export default async function SitterPage() {
  const { auth, me } = await requirePageUser();
  const household = me.households[0]!;
  if (household.role !== 'sitter') redirect('/family/sitter');
  const overview = await sitterOverview(auth);
  const windows = overview ? [] : await listSitterAccess(auth, household.id).catch(() => []);
  return (
    <SitterHome
      overview={overview}
      windows={windows}
      timezone={household.timezone}
      householdName={household.name}
    />
  );
}
