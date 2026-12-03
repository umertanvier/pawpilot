import type { Metadata } from 'next';
import { Check } from 'lucide-react';
import { PLANS, PLAN_CODES, formatBytes, type PlanFeatureKey } from '@pawpilot/shared';
import { ButtonLink } from '@/components/ui/button';

export const metadata: Metadata = {
  title: 'Plans and pricing',
  description: 'PawPilot Free, Plus and Family plans for dog and cat owners.',
  alternates: { canonical: '/pricing' },
};

const featureLabels: Partial<Record<PlanFeatureKey, string>> = {
  advancedReminders: 'Multiple daily and refill reminders',
  expenses: 'Pet Wallet expense tracking',
  vetVisitPrep: 'Vet visit prep summaries',
  downloadableReports: 'Downloadable reports',
  vetBillRescue: 'Vet Bill Rescue tools',
  naturalLanguageSearch: 'Search in plain English',
  sitterMode: 'Temporary pet sitter access',
  insurance: 'Insurance organizer',
  claimPack: 'Insurance claim packs',
  caregiverCoordination: 'Task assignment and responsibility chart',
  assistanceFinder: 'Financial assistance finder',
  emergencyCard: 'Emergency pet card',
};

const price = (cents: number) => (cents === 0 ? '$0' : `$${(cents / 100).toFixed(2)}`);

export default function PricingPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-8 sm:px-8">
      <h1 className="text-[36px] font-extrabold tracking-tight text-ink sm:text-[44px]">
        Plans and pricing
      </h1>
      <p className="mt-3 max-w-[62ch] text-[17px] text-muted">
        Start free with one pet. Prices below are planned launch prices in US dollars and may change
        before launch; the price you see in the App Store, Google Play or at checkout is the one you
        pay.
      </p>
      <div className="mt-10 grid gap-6 lg:grid-cols-3">
        {PLAN_CODES.map((code) => {
          const plan = PLANS[code];
          const highlight = code === 'family';
          return (
            <section
              key={code}
              aria-labelledby={`plan-${code}`}
              className={`flex flex-col rounded-xl p-6 shadow-card ${highlight ? 'bg-ink text-bg' : 'bg-surface text-ink'}`}
            >
              <h2 id={`plan-${code}`} className="text-xl font-bold">
                {plan.name}
              </h2>
              <p className="mt-3">
                <span className="text-4xl font-extrabold tabular">
                  {price(plan.proposedMonthlyPriceCents)}
                </span>
                <span className="ml-1 opacity-75">/ month</span>
              </p>
              {plan.proposedAnnualPriceCents > 0 && (
                <p className="mt-1 text-[15px] opacity-80">
                  or {price(plan.proposedAnnualPriceCents)} / year · 7-day free trial
                </p>
              )}
              <ul className="mt-5 space-y-2 text-[15px]">
                <li>{plan.limits.maxPets === 1 ? '1 pet' : `Up to ${plan.limits.maxPets} pets`}</li>
                <li>
                  {plan.limits.maxMembers === 1
                    ? '1 other household member'
                    : `Up to ${plan.limits.maxMembers} other household members`}
                </li>
                <li>{formatBytes(plan.limits.storageBytes)} of document storage</li>
                <li>{plan.limits.aiExtractionsPerMonth} documents read by AI each month</li>
                <li>{plan.limits.aiMessagesPerMonth} assistant questions each month</li>
              </ul>
              <ul className="mt-5 space-y-2 border-t border-current/15 pt-5 text-[15px]">
                {(Object.keys(featureLabels) as PlanFeatureKey[])
                  .filter((k) => plan.features[k])
                  .map((k) => (
                    <li key={k} className="flex gap-2">
                      <Check className="mt-0.5 size-4 shrink-0" aria-hidden />
                      {featureLabels[k]}
                    </li>
                  ))}
              </ul>
              <div className="mt-auto pt-6">
                <ButtonLink
                  href="/sign-up"
                  variant={highlight ? 'primary' : 'secondary'}
                  className="w-full"
                >
                  {code === 'free' ? 'Create your free account' : 'Start free, upgrade later'}
                </ButtonLink>
              </div>
            </section>
          );
        })}
      </div>
      <p className="mt-6 text-sm text-muted">
        Paid plans aren’t available to buy yet. Everyone starts on Free; upgrades open when
        subscriptions launch.
      </p>
    </div>
  );
}
