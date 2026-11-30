import type { Metadata } from 'next';
import { Calculator, ClipboardList, FileSearch, HandHeart, Scale, Siren } from 'lucide-react';
import Link from 'next/link';
import {
  APPLICATION_STATUS_LABEL,
  BILL_COPY,
  DOC_KIND_LABEL,
  addMonths,
  formatMoney,
  monthsBetween,
} from '@pawpilot/shared';
import { MonthColumns, PlanGate } from '@/components/money/bits';
import { Alert } from '@/components/ui/alert';
import { Card, CardHeader } from '@/components/ui/card';
import { shortDate } from '@/lib/format';
import { moneyContext } from '@/server/money-page';
import { billRescueOverview } from '@/server/services/vet-bills';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'Vet Bill Rescue' };

const ACTIONS = [
  {
    href: '/vet-bills/estimates/new',
    title: 'Understand an estimate or bill',
    body: 'Each charge in plain English, a check that the lines add up, and questions to ask.',
    Icon: FileSearch,
    needs: 'vbr',
  },
  {
    href: '/vet-bills/compare',
    title: 'Compare estimates',
    body: 'Two to four quotes side by side, by kind of charge.',
    Icon: Scale,
    needs: 'vbr',
  },
  {
    href: '/vet-bills/assistance',
    title: 'Find financial help',
    body: 'Nonprofits, teaching hospitals and payment options near your ZIP code. Free on every plan.',
    Icon: HandHeart,
    needs: 'af',
  },
  {
    href: '/vet-bills/applications',
    title: 'Track applications',
    body: 'Checklists, documents and follow-up reminders for each program you apply to.',
    Icon: ClipboardList,
    needs: 'af',
  },
  {
    href: '/vet-bills/costs',
    title: 'Work out what you’ll pay',
    body: 'The bill, minus insurance and assistance — with every figure’s source shown.',
    Icon: Calculator,
    needs: 'vbr',
  },
] as const;

export default async function VetBillsPage() {
  const { auth, me } = await requirePageUser();
  const m = await moneyContext(auth, me);
  const o = await billRescueOverview(auth, m.household.id);
  const allows = { vbr: o.planAllows.vetBillRescue, af: o.planAllows.assistanceFinder };
  const year = new Date().getFullYear();
  const thisMonth = new Date().toISOString().slice(0, 7);
  const months = monthsBetween(addMonths(thisMonth, -11), thisMonth);
  const hist = new Map(o.vetCostHistory.map((h) => [h.month, h.actualCents]));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex gap-3 rounded-xl border-2 border-danger/40 bg-danger-bg px-4 py-3 text-danger">
        <Siren className="mt-0.5 size-5 shrink-0" aria-hidden />
        <p className="text-[15px] font-semibold leading-6">{BILL_COPY.urgent}</p>
      </div>

      {o.ready > 0 && allows.vbr && (
        <Alert
          tone="info"
          title={`${o.ready} confirmed vet ${o.ready === 1 ? 'document is' : 'documents are'} ready`}
        >
          <Link href="/vet-bills/estimates/new" className="font-semibold underline">
            Open one here
          </Link>{' '}
          to see each charge explained.
        </Alert>
      )}

      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {ACTIONS.map(({ href, title, body, Icon, needs }) => {
          const ok = allows[needs];
          return (
            <li key={href}>
              <Link
                href={ok ? href : '/settings/subscription'}
                className="flex h-full flex-col gap-2 rounded-xl bg-surface p-5 shadow-card transition-colors hover:bg-surface-muted"
              >
                <span className="grid size-10 place-items-center rounded-lg bg-peach text-primary-strong">
                  <Icon className="size-5" aria-hidden />
                </span>
                <span className="text-base font-bold text-ink">{title}</span>
                <span className="text-[15px] text-muted">{body}</span>
                {!ok && (
                  <span className="text-sm font-semibold text-primary-strong">
                    Plus and Family plans
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>

      {!allows.vbr && (
        <PlanGate title="Estimates, comparisons and cost planning are part of Plus and Family">
          On the Free plan you can still use the Assistance Finder and track applications for
          financial help.
        </PlanGate>
      )}

      {allows.vbr && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader title="Recent estimates and bills" />
            {o.estimates.length === 0 ? (
              <p className="text-[15px] text-muted">None yet.</p>
            ) : (
              <ul className="flex flex-col divide-y divide-line">
                {o.estimates.slice(0, 5).map((e) => (
                  <li key={e.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <Link
                        href={`/vet-bills/estimates/${e.id}`}
                        className="block truncate text-[15px] font-semibold hover:underline"
                      >
                        {e.label}
                      </Link>
                      <p className="text-sm text-muted">
                        {e.petName} · {DOC_KIND_LABEL[e.docKind]}
                        {e.documentDate ? ` · ${shortDate(e.documentDate, year)}` : ''}
                      </p>
                    </div>
                    <span className="tabular shrink-0 text-[15px] font-semibold">
                      {e.totalCents != null
                        ? formatMoney(e.totalCents)
                        : e.totalHighCents != null
                          ? `${formatMoney(e.totalLowCents)}–${formatMoney(e.totalHighCents)}`
                          : ''}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card>
            <CardHeader
              title="Vet costs, last 12 months"
              description="Vet visits, emergency care, medication and routine care you’ve recorded as paid."
            />
            <MonthColumns
              title="Paid each month"
              months={months}
              series={[
                { key: 'paid', label: 'Paid', values: months.map((mo) => hist.get(mo) ?? 0) },
              ]}
              height={150}
            />
          </Card>
          {o.comparisons.length > 0 && (
            <Card>
              <CardHeader title="Comparisons" />
              <ul className="flex flex-col gap-2">
                {o.comparisons.map((c) => (
                  <li key={c.id}>
                    <Link
                      href={`/vet-bills/compare/${c.id}`}
                      className="text-[15px] font-semibold hover:underline"
                    >
                      {c.title}
                    </Link>
                    <span className="text-sm text-muted">
                      {' '}
                      · {c.petName} · {c.count} estimates
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {o.cases.length > 0 && (
            <Card>
              <CardHeader title="What you’ll pay" />
              <ul className="flex flex-col gap-2">
                {o.cases.map((c) => (
                  <li key={c.id} className="flex justify-between gap-3">
                    <Link
                      href={`/vet-bills/costs#case-${c.id}`}
                      className="text-[15px] font-semibold hover:underline"
                    >
                      {c.title}
                    </Link>
                    <span className="tabular text-[15px]">
                      {c.outOfPocket.remainingCents != null
                        ? `${formatMoney(c.outOfPocket.remainingCents)} left`
                        : '—'}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}

      {o.applications.length > 0 && (
        <Card>
          <CardHeader title="Your applications for help" />
          <ul className="flex flex-col divide-y divide-line">
            {o.applications.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                <Link
                  href={`/vet-bills/applications/${a.id}`}
                  className="text-[15px] font-semibold hover:underline"
                >
                  {a.program.name}
                </Link>
                <span className="text-sm text-muted">
                  {APPLICATION_STATUS_LABEL[a.status]}
                  {a.followUpOn ? ` · follow up ${shortDate(a.followUpOn, year)}` : ''}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
