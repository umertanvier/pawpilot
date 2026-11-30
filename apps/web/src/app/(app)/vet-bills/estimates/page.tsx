import type { Metadata } from 'next';
import { FileSearch, Plus } from 'lucide-react';
import Link from 'next/link';
import { DOC_KIND_LABEL, formatMoney } from '@pawpilot/shared';
import { PlanGate, SourceTag } from '@/components/money/bits';
import { ButtonLink } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { shortDate } from '@/lib/format';
import { moneyContext } from '@/server/money-page';
import { listEstimates } from '@/server/services/vet-bills';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'Estimates and bills' };

export default async function EstimatesPage() {
  const { auth, me } = await requirePageUser();
  const m = await moneyContext(auth, me);
  if (!m.features.vetBillRescue)
    return (
      <PlanGate title="Understanding estimates and bills is part of Plus and Family">
        See each charge in plain English, check the lines add up, compare quotes and get questions
        to ask your vet.
      </PlanGate>
    );
  const estimates = await listEstimates(auth, { householdId: m.household.id });
  const year = new Date().getFullYear();
  return (
    <Card>
      <CardHeader
        title="Estimates and bills"
        action={
          m.canManageAny && (
            <ButtonLink href="/vet-bills/estimates/new" size="sm">
              <Plus className="size-4" aria-hidden /> Add an estimate or bill
            </ButtonLink>
          )
        }
      />
      {estimates.length === 0 ? (
        <EmptyState icon={<FileSearch className="size-5" aria-hidden />} title="No estimates yet">
          Add an estimate before treatment, or a bill afterwards, to see each charge explained.
        </EmptyState>
      ) : (
        <ul className="flex flex-col divide-y divide-line">
          {estimates.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <Link
                  href={`/vet-bills/estimates/${e.id}`}
                  className="block truncate text-[15px] font-semibold hover:underline"
                >
                  {e.label}
                </Link>
                <p className="text-sm text-muted">
                  {e.petName} · {DOC_KIND_LABEL[e.docKind]}
                  {e.documentDate ? ` · ${shortDate(e.documentDate, year)}` : ''} · {e.items.length}{' '}
                  line
                  {e.items.length === 1 ? '' : 's'}
                </p>
                {e.urgent && <SourceTag>Mentions urgent care</SourceTag>}
              </div>
              <span className="tabular text-[15px] font-semibold">
                {e.totalCents != null
                  ? formatMoney(e.totalCents)
                  : e.totalHighCents != null
                    ? `${formatMoney(e.totalLowCents)}–${formatMoney(e.totalHighCents)}`
                    : 'No total'}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
