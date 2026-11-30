import type { Metadata } from 'next';
import { PlanGate } from '@/components/money/bits';
import { NewEstimate } from '@/components/vet-bills/new-estimate';
import { moneyContext } from '@/server/money-page';
import { billDocumentCandidates, listEstimates } from '@/server/services/vet-bills';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'Add an estimate or bill' };

export default async function NewEstimatePage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string }>;
}) {
  const { auth, me } = await requirePageUser();
  const m = await moneyContext(auth, me);
  if (!m.features.vetBillRescue)
    return (
      <PlanGate title="Understanding estimates and bills is part of Plus and Family">
        See each charge in plain English, check the lines add up, and get questions to ask your vet.
      </PlanGate>
    );
  const { from } = await searchParams;
  const [candidates, estimates] = await Promise.all([
    billDocumentCandidates(auth, m.household.id),
    listEstimates(auth, { householdId: m.household.id }),
  ]);
  return (
    <NewEstimate
      candidates={candidates}
      pets={m.walletPets.filter((p) => p.canManage)}
      related={estimates
        .filter((e) => e.docKind === 'estimate')
        .map((e) => ({ id: e.id, petId: e.petId, label: e.label }))}
      highlight={from ?? null}
    />
  );
}
