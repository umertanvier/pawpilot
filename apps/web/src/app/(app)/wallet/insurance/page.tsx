import type { Metadata } from 'next';
import { Suspense } from 'react';
import { InsurancePanel } from '@/components/money/insurance-panel';
import { EmptyState } from '@/components/ui/empty-state';
import { moneyContext } from '@/server/money-page';
import { moneyReady } from '@/server/services/expenses';
import { listClaims, listPolicies } from '@/server/services/insurance';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'Insurance and claims' };

export default async function InsurancePage() {
  const { auth, me } = await requirePageUser();
  const m = await moneyContext(auth, me);
  if (!m.owner && m.insurancePets.length === 0)
    return (
      <EmptyState title="Insurance details aren’t shared with you">
        The household owner decides who can see insurance details for each pet.
      </EmptyState>
    );
  const allowed = m.features.insurance;
  const [policies, claims, ready] = allowed
    ? await Promise.all([
        listPolicies(auth, { householdId: m.household.id }),
        listClaims(auth, { householdId: m.household.id }),
        moneyReady(auth, m.household.id),
      ])
    : [[], [], []];
  return (
    <Suspense>
      <InsurancePanel
        policies={policies}
        claims={claims}
        pets={m.insurancePets}
        insuranceAllowed={allowed}
        claimPackAllowed={m.features.claimPack}
        readyInsurance={ready.filter((r) => r.kind === 'insurance')}
      />
    </Suspense>
  );
}
