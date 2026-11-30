'use client';
import { FileCheck2, Plus, Receipt, Wallet } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  EXPENSE_KIND_LABEL,
  formatMoney,
  type ExpenseCategoryDto,
  type ExpenseDto,
  type MoneyReadyItemDto,
  type WalletSummaryDto,
} from '@pawpilot/shared';
import { apiFetch, ApiClientError } from '@/lib/api-client';
import { shortDate } from '@/lib/format';
import { Alert } from '../ui/alert';
import { Button, ButtonLink } from '../ui/button';
import { Card, CardHeader } from '../ui/card';
import { EmptyState } from '../ui/empty-state';
import { SelectField } from '../ui/field';
import { MonthColumns, ShareBars, todayLocal } from './bits';
import { ExpenseDialog, type ExpensePrefill, type WalletPet } from './expense-form';

type Period = '12m' | 'this_year' | 'last_year';

function range(p: Period): { from?: string; to?: string } {
  const y = new Date().getFullYear();
  if (p === 'this_year') return { from: `${y}-01-01`, to: todayLocal() };
  if (p === 'last_year') return { from: `${y - 1}-01-01`, to: `${y - 1}-12-31` };
  return {};
}

export function WalletOverview({
  initialSummary,
  ready,
  recent,
  categories,
  pets,
  canShared,
  canAdd,
}: {
  initialSummary: WalletSummaryDto;
  ready: MoneyReadyItemDto[];
  recent: ExpenseDto[];
  categories: ExpenseCategoryDto[];
  pets: WalletPet[];
  canShared: boolean;
  canAdd: boolean;
}) {
  const router = useRouter();
  const [summary, setSummary] = useState(initialSummary);
  const [period, setPeriod] = useState<Period>('12m');
  const [petFilter, setPetFilter] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ prefill: ExpensePrefill | null } | null>(null);
  const [dismissing, setDismissing] = useState<string | null>(null);

  async function load(p: Period, pet: string) {
    setLoading(true);
    setError(null);
    const q = new URLSearchParams();
    const r = range(p);
    if (r.from) q.set('from', r.from);
    if (r.to) q.set('to', r.to);
    if (pet) q.set('petId', pet);
    try {
      setSummary(await apiFetch<WalletSummaryDto>(`/wallet/summary?${q}`));
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : 'Couldn’t load the totals.');
    } finally {
      setLoading(false);
    }
  }

  async function dismiss(item: MoneyReadyItemDto) {
    setDismissing(item.documentId);
    try {
      await apiFetch('/wallet/ready', { body: { documentId: item.documentId, kind: item.kind } });
      setNotice(`“${item.documentTitle}” won’t be suggested again.`);
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : 'Couldn’t dismiss it.');
    } finally {
      setDismissing(null);
    }
  }

  const year = new Date().getFullYear();
  const monthsWithSpend = summary.byMonth.filter((m) => m.actualCents > 0).length;
  const avg = summary.byMonth.length ? Math.round(summary.actualCents / summary.byMonth.length) : 0;

  return (
    <div className="flex flex-col gap-6">
      {notice && <Alert tone="success">{notice}</Alert>}
      {error && <Alert tone="danger">{error}</Alert>}

      <Card>
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-muted">
              {period === '12m'
                ? 'Spent in the last 12 months'
                : period === 'this_year'
                  ? `Spent in ${year} so far`
                  : `Spent in ${year - 1}`}
            </p>
            <p className="tabular text-[40px] font-extrabold leading-tight tracking-tight text-ink">
              {formatMoney(summary.actualCents)}
            </p>
            <p className="mt-1 text-[15px] text-muted">
              {summary.count === 0
                ? 'Nothing recorded for this period yet.'
                : `About ${formatMoney(avg, 'USD', { whole: true })} a month on average`}
              {summary.estimatedCents > 0 &&
                ` · ${formatMoney(summary.estimatedCents)} more estimated, not counted as spent`}
            </p>
            {summary.upcomingEstimatedCents > 0 && (
              <p className="mt-1 text-[15px] text-muted">
                Coming up: {formatMoney(summary.upcomingEstimatedCents)} in estimated costs (
                {summary.upcomingCount} {summary.upcomingCount === 1 ? 'cost' : 'costs'}), not
                counted as spent.
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-44">
              <SelectField
                label="Period"
                value={period}
                onChange={(e) => {
                  const p = e.target.value as Period;
                  setPeriod(p);
                  void load(p, petFilter);
                }}
              >
                <option value="12m">Last 12 months</option>
                <option value="this_year">This year</option>
                <option value="last_year">Last year</option>
              </SelectField>
            </div>
            {pets.length > 1 || canShared ? (
              <div className="w-44">
                <SelectField
                  label="Pet"
                  value={petFilter}
                  onChange={(e) => {
                    setPetFilter(e.target.value);
                    void load(period, e.target.value);
                  }}
                >
                  <option value="">All pets</option>
                  {pets.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                  {canShared && <option value="shared">Shared costs</option>}
                </SelectField>
              </div>
            ) : null}
            {canAdd && (
              <Button
                onClick={() => setDialog({ prefill: null })}
                icon={<Plus className="size-4" aria-hidden />}
              >
                Add expense
              </Button>
            )}
          </div>
        </div>
        <div aria-busy={loading || undefined} className={loading ? 'opacity-60' : ''}>
          {monthsWithSpend === 0 && summary.estimatedCents === 0 ? (
            <EmptyState
              icon={<Wallet className="size-5" aria-hidden />}
              title="No spending to chart yet"
            >
              Add an expense, or confirm a vet invoice in the Care Inbox and add it from “Ready to
              add” below.
            </EmptyState>
          ) : (
            <MonthColumns
              title="Paid each month"
              months={summary.byMonth.map((m) => m.key)}
              series={[
                { key: 'paid', label: 'Paid', values: summary.byMonth.map((m) => m.actualCents) },
                ...(summary.byMonth.some((m) => m.estimatedCents > 0)
                  ? [
                      {
                        key: 'estimated' as const,
                        label: 'Estimated',
                        values: summary.byMonth.map((m) => m.estimatedCents || null),
                      },
                    ]
                  : []),
              ]}
            />
          )}
        </div>
        {summary.otherCurrencies.length > 0 && (
          <p className="mt-4 text-sm text-muted">
            Not included above (other currencies):{' '}
            {summary.otherCurrencies
              .map((c) => `${formatMoney(c.actualCents, c.currency)} (${c.count})`)
              .join(', ')}
          </p>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="By category" description="Paid in this period." />
          <ShareBars
            emptyText="Nothing paid in this period."
            rows={summary.byCategory
              .filter((r) => r.actualCents > 0)
              .map((r) => ({ key: r.key, label: r.label, cents: r.actualCents }))}
          />
        </Card>
        <Card>
          <CardHeader
            title="By pet"
            description="Shared costs are ones not tied to a single pet."
          />
          <ShareBars
            emptyText="Nothing paid in this period."
            rows={summary.byPet
              .filter((r) => r.actualCents > 0)
              .map((r) => ({ key: r.key, label: r.label, cents: r.actualCents }))}
          />
        </Card>
      </div>

      {ready.length > 0 && (
        <Card>
          <CardHeader
            title="Ready to add"
            description="Money details from documents you confirmed in the Care Inbox. Nothing is added until you check it and save."
          />
          <ul className="flex flex-col divide-y divide-line">
            {ready.map((r) => (
              <li
                key={`${r.documentId}-${r.kind}`}
                className="flex flex-wrap items-center gap-3 py-3"
              >
                <div className="grid size-10 shrink-0 place-items-center rounded-lg bg-mint text-success">
                  <FileCheck2 className="size-5" aria-hidden />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-semibold text-ink">{r.documentTitle}</p>
                  <p className="text-sm text-muted">
                    {r.petName}
                    {r.documentDate ? ` · ${shortDate(r.documentDate, year)}` : ''}
                    {r.kind === 'expense' &&
                      ` · ${r.suggestion.amountCents != null ? formatMoney(r.suggestion.amountCents) : 'no total found'}`}
                    {r.kind === 'estimate' && ' · an estimate'}
                    {r.kind === 'insurance' &&
                      ` · insurance details${r.suggestion.insurerName ? ` from ${r.suggestion.insurerName}` : ''}`}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {r.kind === 'expense' && canAdd && (
                    <Button
                      size="sm"
                      onClick={() =>
                        setDialog({
                          prefill: {
                            petId: r.petId,
                            amountCents: r.suggestion.paidCents ?? r.suggestion.amountCents,
                            spentOn: r.suggestion.spentOn ?? r.documentDate,
                            provider: r.suggestion.provider,
                            categorySlug: 'vet_visits',
                            fromReadyDocumentId: r.documentId,
                            documentTitle: r.documentTitle,
                          },
                        })
                      }
                    >
                      Review and add
                    </Button>
                  )}
                  {r.kind === 'estimate' && (
                    <ButtonLink size="sm" href={`/vet-bills/estimates/new?from=${r.documentId}`}>
                      Open in Vet Bill Rescue
                    </ButtonLink>
                  )}
                  {r.kind === 'insurance' && (
                    <ButtonLink size="sm" href={`/wallet/insurance?fromDoc=${r.documentId}`}>
                      Review policy details
                    </ButtonLink>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    loading={dismissing === r.documentId}
                    onClick={() => dismiss(r)}
                  >
                    Don’t add
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <CardHeader
          title="Recent expenses"
          action={
            <ButtonLink href="/wallet/expenses" size="sm" variant="secondary">
              See all expenses
            </ButtonLink>
          }
        />
        {recent.length === 0 ? (
          <EmptyState icon={<Receipt className="size-5" aria-hidden />} title="No expenses yet">
            Keep track of vet bills, food, grooming and more. Totals and charts fill in as you add
            them.
          </EmptyState>
        ) : (
          <ul className="flex flex-col divide-y divide-line">
            {recent.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-4 py-3">
                <div className="min-w-0">
                  <Link
                    href={`/wallet/expenses?expense=${e.id}`}
                    className="block truncate text-[15px] font-semibold text-ink hover:underline"
                  >
                    {e.description || e.provider || e.categoryName}
                  </Link>
                  <p className="text-sm text-muted">
                    {shortDate(e.spentOn, year)} · {e.categoryName} · {e.petName ?? 'Shared'}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="tabular text-[15px] font-semibold text-ink">
                    {formatMoney(e.amountCents, e.currency)}
                  </p>
                  {e.kind === 'estimated' && (
                    <p className="text-xs font-semibold text-warning">
                      {EXPENSE_KIND_LABEL.estimated}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <ExpenseDialog
        open={dialog !== null}
        onClose={() => setDialog(null)}
        onSaved={(e) => {
          setDialog(null);
          setNotice(
            `Added ${formatMoney(e.amountCents, e.currency)} for ${e.petName ?? 'shared costs'}.`,
          );
          void load(period, petFilter);
          router.refresh();
        }}
        categories={categories}
        pets={pets}
        canShared={canShared}
        prefill={dialog?.prefill}
      />
    </div>
  );
}
