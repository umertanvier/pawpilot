import type { Metadata } from 'next';
import { PlanGate } from '@/components/money/bits';
import { EstimateDetail } from '@/components/vet-bills/estimate-detail';
import { aiConfigured } from '@/server/env';
import { moneyContext } from '@/server/money-page';
import { loadOr404 } from '@/server/page-load';
import { listCategories } from '@/server/services/expenses';
import { getEstimate, latestAnalysis, listEstimates } from '@/server/services/vet-bills';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'Estimate' };

export default async function EstimatePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const { id } = await params;
  const { saved } = await searchParams;
  const { auth, me } = await requirePageUser();
  const m = await moneyContext(auth, me);
  if (!m.features.vetBillRescue)
    return (
      <PlanGate title="Vet Bill Rescue is part of Plus and Family">
        Upgrade to see estimates explained.
      </PlanGate>
    );
  const estimate = await loadOr404(id, (x) => getEstimate(auth, x));
  const [analysis, all, categories] = await Promise.all([
    latestAnalysis(auth, estimate.id),
    listEstimates(auth, { householdId: m.household.id }),
    m.features.expenses ? listCategories(auth, m.household.id) : Promise.resolve([]),
  ]);
  const rel = estimate.relatedEstimateId
    ? all.find((e) => e.id === estimate.relatedEstimateId)
    : null;
  return (
    <EstimateDetail
      estimate={estimate}
      analysis={analysis}
      ai={{ configured: aiConfigured(), consent: me.privacy.aiProcessingConsent }}
      pets={m.walletPets.filter((p) => p.canManage)}
      related={all
        .filter((e) => e.docKind === 'estimate')
        .map((e) => ({ id: e.id, petId: e.petId, label: e.label }))}
      relatedEstimate={rel ? { id: rel.id, label: rel.label } : null}
      wallet={
        m.features.expenses
          ? { allowed: true, categories, pets: m.walletPets, canShared: m.canShared }
          : null
      }
      justSaved={saved === '1'}
    />
  );
}
