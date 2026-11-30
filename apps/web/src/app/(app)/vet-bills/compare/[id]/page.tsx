import type { Metadata } from 'next';
import { PlanGate } from '@/components/money/bits';
import { ComparisonView } from '@/components/vet-bills/comparison';
import { moneyContext } from '@/server/money-page';
import { loadOr404 } from '@/server/page-load';
import { getComparison } from '@/server/services/vet-bills';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'Estimate comparison' };

export default async function ComparisonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { auth, me } = await requirePageUser();
  const m = await moneyContext(auth, me);
  if (!m.features.vetBillRescue)
    return (
      <PlanGate title="Comparing estimates is part of Plus and Family">
        Upgrade to compare estimates.
      </PlanGate>
    );
  const comparison = await loadOr404(id, (x) => getComparison(auth, x));
  return <ComparisonView comparison={comparison} />;
}
