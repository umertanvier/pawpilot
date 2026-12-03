import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AppShell } from '@/components/app/app-shell';
import { DeletionBanner } from '@/components/app/deletion-banner';
import { BillingBanner } from '@/components/billing/billing-banner';
import { withService } from '@/server/db';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { robots: { index: false, follow: false } };

// Signed-in pages are always rendered per request (they read the session cookie).
export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { me } = await requirePageUser();
  const household = me.households[0];
  if (!household) redirect('/welcome');
  // Owners hear about a payment problem everywhere, while the store keeps retrying.
  const billing =
    household.role === 'owner'
      ? (
          await withService(
            (tx) => tx<{ status: string; grace_period_ends_at: Date | null }[]>`
              select status::text, grace_period_ends_at from public.subscriptions
               where household_id = ${household.id} and status in ('in_grace_period', 'in_billing_retry')
                 and plan_code <> 'free'`,
          )
        )[0]
      : undefined;
  return (
    <AppShell
      userName={me.displayName || me.fullName || me.email}
      householdName={household.name}
      sitter={household.role === 'sitter'}
    >
      {me.deletionScheduledAt && <DeletionBanner purgeAt={me.deletionScheduledAt} />}
      {billing && (
        <BillingBanner
          graceEndsAt={
            billing.grace_period_ends_at
              ? new Date(billing.grace_period_ends_at).toISOString()
              : null
          }
          timezone={household.timezone}
        />
      )}
      {children}
    </AppShell>
  );
}
