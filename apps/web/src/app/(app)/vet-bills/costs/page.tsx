import type { Metadata } from 'next';
import { CLAIM_STATUS_LABEL, formatMoney } from '@pawpilot/shared';
import { PlanGate } from '@/components/money/bits';
import { CostCases } from '@/components/vet-bills/cost-cases';
import { moneyContext } from '@/server/money-page';
import { listApplications } from '@/server/services/assistance';
import { listClaims } from '@/server/services/insurance';
import { listCases, listEstimates } from '@/server/services/vet-bills';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'What you’ll pay' };

export default async function CostsPage() {
  const { auth, me } = await requirePageUser();
  const m = await moneyContext(auth, me);
  if (!m.features.vetBillRescue)
    return (
      <PlanGate title="Working out what you’ll pay is part of Plus and Family">
        Link an estimate or bill, insurance and assistance to see what’s left to pay.
      </PlanGate>
    );
  const [cases, estimates, claims, apps] = await Promise.all([
    listCases(auth, m.household.id),
    listEstimates(auth, { householdId: m.household.id }),
    m.features.insurance
      ? listClaims(auth, { householdId: m.household.id })
      : Promise.resolve(null),
    listApplications(auth, m.household.id),
  ]);
  const total = (e: (typeof estimates)[number]) =>
    e.totalCents != null
      ? formatMoney(e.totalCents)
      : e.totalHighCents != null
        ? `${formatMoney(e.totalLowCents)}–${formatMoney(e.totalHighCents)}`
        : 'no total';
  return (
    <CostCases
      cases={cases}
      pets={m.walletPets.filter((p) => p.canManage).map((p) => ({ id: p.id, name: p.name }))}
      estimates={estimates
        .filter((e) => e.docKind === 'estimate')
        .map((e) => ({ id: e.id, petId: e.petId, label: `${e.label} (${total(e)})` }))}
      invoices={estimates
        .filter((e) => e.docKind !== 'estimate')
        .map((e) => ({ id: e.id, petId: e.petId, label: `${e.label} (${total(e)})` }))}
      claims={
        claims?.map((c) => ({
          id: c.id,
          petId: c.petId,
          label: `${c.title} · ${CLAIM_STATUS_LABEL[c.status]}`,
        })) ?? null
      }
      applications={apps.map((a) => ({ id: a.id, petId: a.petId, label: a.program.name }))}
    />
  );
}
