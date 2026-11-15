import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AppShell } from '@/components/app/app-shell';
import { DeletionBanner } from '@/components/app/deletion-banner';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { robots: { index: false, follow: false } };

// Signed-in pages are always rendered per request (they read the session cookie).
export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { me } = await requirePageUser();
  const household = me.households[0];
  if (!household) redirect('/welcome');
  return (
    <AppShell
      userName={me.displayName || me.fullName || me.email}
      householdName={household.name}
      sitter={household.role === 'sitter'}
    >
      {me.deletionScheduledAt && <DeletionBanner purgeAt={me.deletionScheduledAt} />}
      {children}
    </AppShell>
  );
}
