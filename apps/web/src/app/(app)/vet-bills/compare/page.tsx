import type { Metadata } from 'next';
import { formatMoney } from '@pawpilot/shared';
import { PlanGate } from '@/components/money/bits';
import { ComparisonsHome } from '@/components/vet-bills/comparison';
import { moneyContext } from '@/server/money-page';
import { listComparisons, listEstimates } from '@/server/services/vet-bills';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'Compare estimates' };

export default async function ComparePage() {
  const { auth, me } = await requirePageUser();
  const m = await moneyContext(auth, me);
  if (!m.features.vetBillRescue)
    return (
      <PlanGate title="Comparing estimates is part of Plus and Family">
        Put two to four estimates side by side, by kind of charge, with questions to ask.
      </PlanGate>
    );
  const [comparisons, estimates] = await Promise.all([
    listComparisons(auth, m.household.id),
    listEstimates(auth, { householdId: m.household.id }),
  ]);
  const manage = m.walletPets.filter((p) => p.canManage);
  return (
    <ComparisonsHome
      comparisons={comparisons}
      pets={manage}
      canCreate={manage.length > 0}
      estimates={estimates.map((e) => ({
        id: e.id,
        petId: e.petId,
        label: e.label,
        date: e.documentDate,
        total:
          e.totalCents != null
            ? formatMoney(e.totalCents)
            : e.totalHighCents != null
              ? `${formatMoney(e.totalLowCents)}–${formatMoney(e.totalHighCents)}`
              : 'No total',
      }))}
    />
  );
}
