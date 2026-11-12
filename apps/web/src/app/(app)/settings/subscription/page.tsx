import type { Metadata } from 'next';
import { PLANS, formatBytes } from '@pawpilot/shared';
import Link from 'next/link';
import { SettingsPage } from '@/components/app/settings-page';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'Plan' };

export default async function SubscriptionPage() {
  const { me } = await requirePageUser();
  const h = me.households[0]!;
  const plan = PLANS[h.plan];
  return (
    <SettingsPage title="Plan" description={`${h.name} is on the ${plan.name} plan.`}>
      <dl className="grid gap-4 sm:grid-cols-2">
        {[
          ['Pets', plan.limits.maxPets === 1 ? '1 pet' : `Up to ${plan.limits.maxPets}`],
          ['Other household members', String(plan.limits.maxMembers)],
          ['Document storage', formatBytes(plan.limits.storageBytes)],
          ['AI document reads per month', String(plan.limits.aiExtractionsPerMonth)],
          ['Assistant questions per month', String(plan.limits.aiMessagesPerMonth)],
        ].map(([k, v]) => (
          <div key={k} className="rounded-lg bg-surface-muted px-4 py-3">
            <dt className="text-sm text-muted">{k}</dt>
            <dd className="text-lg font-bold text-ink tabular">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-6 text-[15px] text-muted">
        Upgrades, renewals and restoring purchases arrive when subscriptions launch. Compare plans
        on the{' '}
        <Link href="/pricing" className="font-semibold text-primary-strong underline">
          pricing page
        </Link>
        .
      </p>
    </SettingsPage>
  );
}
