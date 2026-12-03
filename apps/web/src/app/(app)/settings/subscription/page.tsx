import type { Metadata } from 'next';
import { ExternalLink, Lock } from 'lucide-react';
import Link from 'next/link';
import { PLANS, formatBytes, type UsageItem } from '@pawpilot/shared';
import { SettingsPage } from '@/components/app/settings-page';
import { PlanPicker } from '@/components/billing/plan-picker';
import { SyncButton } from '@/components/billing/subscription-actions';
import { Alert } from '@/components/ui/alert';
import { env } from '@/server/env';
import { getSubscription } from '@/server/services/billing';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'Plan' };

const amount = (u: UsageItem, n: number) => (u.unit === 'bytes' ? formatBytes(n) : String(n));

export default async function SubscriptionPage() {
  const { auth, me } = await requirePageUser();
  const s = await getSubscription(auth);
  const plan = PLANS[s.plan];
  const paid = s.plan !== 'free';
  return (
    <SettingsPage title="Plan" description={`${s.householdName} is on the ${plan.name} plan.`}>
      <div className="flex flex-col gap-8">
        <section aria-labelledby="sub-status" className="flex flex-col gap-3">
          <h2 id="sub-status" className="text-lg font-bold text-ink">
            Your plan: {plan.name}
          </h2>
          {s.billingIssue ? (
            <Alert tone="warning" title="Payment problem">
              {s.summary}
            </Alert>
          ) : (
            <p className="text-[15px] text-ink">{s.summary}</p>
          )}
          {paid && s.isOwner && (
            <div className="flex flex-wrap items-center gap-3">
              {s.manageUrl ? (
                <a
                  href={s.manageUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-surface px-5 text-[15px] font-semibold text-ink hover:bg-surface-muted"
                >
                  {s.billingIssue ? 'Update payment method' : 'Change or cancel'} in{' '}
                  {s.storeLabel ?? 'your account'}
                  <ExternalLink className="size-4" aria-hidden />
                </a>
              ) : (
                <p className="text-[15px] text-muted">
                  To change or cancel, open your subscriptions in{' '}
                  {s.storeLabel ?? 'the store you subscribed with'}.
                </p>
              )}
              {s.billing.sync && <SyncButton />}
            </div>
          )}
          {!s.isOwner && (
            <p className="text-[15px] text-muted">Only the household owner can change the plan.</p>
          )}
        </section>

        <section aria-labelledby="sub-usage">
          <h2 id="sub-usage" className="mb-3 text-lg font-bold text-ink">
            Usage
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {s.usage.map((u) => {
              const pct = Math.min(100, u.limit ? Math.round((u.used / u.limit) * 100) : 0);
              return (
                <li key={u.key} className="rounded-lg bg-surface-muted px-4 py-3">
                  <p className="text-sm text-muted">{u.label}</p>
                  <p className="text-lg font-bold tabular text-ink">
                    {amount(u, u.used)}{' '}
                    <span className="text-[15px] font-normal text-muted">
                      of {amount(u, u.limit)}
                    </span>
                  </p>
                  <div
                    className="mt-2 h-2 overflow-hidden rounded-full bg-surface"
                    role="progressbar"
                    aria-label={u.label}
                    aria-valuenow={pct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <div
                      className={`h-full rounded-full ${u.over ? 'bg-danger' : pct >= 80 ? 'bg-warning' : 'bg-primary'}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  {u.over && (
                    <p className="mt-1 text-sm text-danger">
                      Above this plan’s limit — nothing is removed, but you can’t add more.
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-sm text-muted">
            AI allowances start again on the 1st of each month.
          </p>
        </section>

        {s.readOnly.length > 0 && (
          <Alert tone="info" title="Kept for you, read-only">
            Your plan no longer includes these, so they’re kept but can’t be changed:{' '}
            {s.readOnly.map((r) => `${r.label.toLowerCase()} (${r.count})`).join(', ')}. You can
            still view, export or delete them, or upgrade to change them again.
          </Alert>
        )}

        {s.isOwner && (
          <section aria-labelledby="sub-choose" className="flex flex-col gap-3">
            <h2 id="sub-choose" className="text-lg font-bold text-ink">
              {paid ? 'Plans' : 'Upgrade'}
            </h2>
            {paid ? (
              <p className="text-[15px] text-muted">
                To switch between Plus and Family, change your subscription where you bought it
                {s.storeLabel ? ` (${s.storeLabel})` : ''}. In the PawPilot phone app you can switch
                directly from this screen’s phone version.
              </p>
            ) : s.billing.web ? (
              <PlanPicker
                apiKey={env.revenuecatWebApiKey}
                householdId={s.householdId}
                email={me.email}
                currentPlan={s.plan}
                canSync={s.billing.sync}
              />
            ) : (
              <Alert tone="info" title="Subscribe in the PawPilot app">
                Plans can be bought in the PawPilot app for iPhone or Android (Settings → Plan).
                Your plan then works here on the website too, for everyone in your household.
              </Alert>
            )}
            <p className="text-sm text-muted">
              Compare everything on the{' '}
              <Link href="/pricing" className="font-semibold text-primary-strong underline">
                pricing page
              </Link>
              .
            </p>
          </section>
        )}

        <section aria-labelledby="sub-ends" className="rounded-lg border border-line p-4">
          <h2 id="sub-ends" className="mb-2 flex items-center gap-2 text-base font-bold text-ink">
            <Lock className="size-4" aria-hidden /> If a paid plan ends
          </h2>
          <ul className="list-disc space-y-1 pl-5 text-[15px] text-ink">
            <li>
              Nothing is deleted. Every pet, record and document stays, and you can still export it
              all (Settings → Privacy).
            </li>
            <li>
              Plus and Family tools you used — expenses, Vet Bill Rescue, insurance, Vet Visit Prep
              — become read-only: view, export or delete, but not change.
            </li>
            <li>
              Over the Free limits (pets, members, storage), nothing is removed; you just can’t add
              more until you’re under the limit or upgrade.
            </li>
            <li>Family members and sitters keep their access.</li>
          </ul>
        </section>
      </div>
    </SettingsPage>
  );
}
