'use client';
import { Scale, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { BILL_COPY, formatMoney, type ComparisonCell, type ComparisonDto } from '@pawpilot/shared';
import { apiFetch, ApiClientError } from '@/lib/api-client';
import { shortDate } from '@/lib/format';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { Card, CardHeader } from '../ui/card';
import { ConfirmDialog } from '../ui/confirm-dialog';
import { EmptyState } from '../ui/empty-state';
import { SelectField, TextField } from '../ui/field';
import { QuestionsEditor } from './questions-editor';

type EstOption = { id: string; petId: string; label: string; date: string | null; total: string };

export function ComparisonsHome({
  comparisons,
  estimates,
  pets,
  canCreate,
}: {
  comparisons: { id: string; title: string; petName: string; count: number; updatedAt: string }[];
  estimates: EstOption[];
  pets: { id: string; name: string }[];
  canCreate: boolean;
}) {
  const router = useRouter();
  const [petId, setPetId] = useState(
    pets.find((p) => estimates.filter((e) => e.petId === p.id).length >= 2)?.id ??
      pets[0]?.id ??
      '',
  );
  const [title, setTitle] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const forPet = estimates.filter((e) => e.petId === petId);

  async function create(ev: React.FormEvent) {
    ev.preventDefault();
    if (chosen.length < 2) {
      setError('Choose at least two estimates.');
      return;
    }
    setPending(true);
    setError(null);
    try {
      const c = await apiFetch<ComparisonDto>('/estimate-comparisons', {
        body: { petId, title: title.trim() || 'Estimate comparison', estimateIds: chosen },
      });
      router.push(`/vet-bills/compare/${c.id}`);
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : 'Couldn’t compare them.');
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {canCreate && (
        <Card>
          <CardHeader
            title="Compare estimates"
            description={`Choose two to four estimates for the same pet. ${BILL_COPY.lowestPrice}`}
          />
          {error && (
            <div className="mb-3">
              <Alert tone="danger">{error}</Alert>
            </div>
          )}
          <form onSubmit={create} className="flex flex-col gap-4" noValidate>
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                label="Pet"
                value={petId}
                onChange={(e) => {
                  setPetId(e.target.value);
                  setChosen([]);
                }}
              >
                {pets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </SelectField>
              <TextField
                label="Name (optional)"
                placeholder="Dental quotes"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={120}
              />
            </div>
            {forPet.length < 2 ? (
              <p className="text-[15px] text-muted">
                {forPet.length === 0
                  ? 'No estimates for this pet yet.'
                  : 'Only one estimate for this pet so far.'}{' '}
                <Link
                  href="/vet-bills/estimates/new"
                  className="font-semibold text-primary-strong underline"
                >
                  Add an estimate
                </Link>
              </p>
            ) : (
              <fieldset>
                <legend className="mb-2 text-sm font-semibold">
                  Estimates ({chosen.length} of up to 4 chosen)
                </legend>
                <ul className="flex flex-col divide-y divide-line rounded-md border border-line">
                  {forPet.map((e) => (
                    <li key={e.id}>
                      <label className="flex items-center gap-3 px-3 py-2.5">
                        <input
                          type="checkbox"
                          className="size-5 accent-[var(--pp-primary)]"
                          checked={chosen.includes(e.id)}
                          disabled={!chosen.includes(e.id) && chosen.length >= 4}
                          onChange={(ev) =>
                            setChosen(
                              ev.target.checked
                                ? [...chosen, e.id]
                                : chosen.filter((x) => x !== e.id),
                            )
                          }
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[15px] font-semibold">
                            {e.label}
                          </span>
                          <span className="block text-sm text-muted">
                            {e.date ? shortDate(e.date, new Date().getFullYear()) : 'No date'} ·{' '}
                            {e.total}
                          </span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </fieldset>
            )}
            <div>
              <Button type="submit" loading={pending} disabled={chosen.length < 2}>
                Compare side by side
              </Button>
            </div>
          </form>
        </Card>
      )}
      <Card>
        <CardHeader title="Your comparisons" />
        {comparisons.length === 0 ? (
          <EmptyState icon={<Scale className="size-5" aria-hidden />} title="No comparisons yet">
            Comparisons you make are saved here with their questions.
          </EmptyState>
        ) : (
          <ul className="flex flex-col divide-y divide-line">
            {comparisons.map((c) => (
              <li key={c.id} className="py-2.5">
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
        )}
      </Card>
    </div>
  );
}

const cellText = (c: ComparisonCell) =>
  c.amountCents != null
    ? formatMoney(c.amountCents)
    : c.lowCents != null || c.highCents != null
      ? `${formatMoney(c.lowCents)}–${formatMoney(c.highCents)}`
      : null;

export function ComparisonView({ comparison: c }: { comparison: ComparisonDto }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const r = c.result;
  async function remove() {
    setPending(true);
    try {
      await apiFetch(`/estimate-comparisons/${c.id}`, { method: 'DELETE' });
      router.push('/vet-bills/compare');
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : 'Couldn’t delete it.');
      setPending(false);
    }
  }
  return (
    <div className="flex flex-col gap-6">
      {error && <Alert tone="danger">{error}</Alert>}
      <Alert tone="warning">{r.notice}</Alert>
      <Card>
        <CardHeader
          title={c.title}
          description={`${c.petName} · Side by side by kind of charge. Rows marked “Only on some” are charges that not every estimate lists — they may be included elsewhere or not at all.`}
          action={
            c.canEdit && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setConfirm(true)}
                icon={<Trash2 className="size-4" aria-hidden />}
              >
                Delete
              </Button>
            )
          }
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-[15px]">
            <thead>
              <tr className="border-b border-line text-left align-bottom">
                <th className="w-48 py-2 pr-3 text-sm font-semibold text-muted">Kind of charge</th>
                {r.estimates.map((e) => (
                  <th key={e.id} className="py-2 pr-3 font-bold">
                    <Link href={`/vet-bills/estimates/${e.id}`} className="hover:underline">
                      {e.label}
                    </Link>
                    {e.documentDate && (
                      <span className="block text-sm font-normal text-muted">
                        {shortDate(e.documentDate, new Date().getFullYear())}
                      </span>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {r.rows.map((row) => (
                <tr key={row.category} className="border-b border-line/60 align-top">
                  <th scope="row" className="py-2 pr-3 text-left font-semibold">
                    {row.label}
                    {row.differsInScope && (
                      <span className="mt-0.5 block text-xs font-semibold text-warning">
                        Only on some
                      </span>
                    )}
                  </th>
                  {row.cells.map((cell, i) => (
                    <td key={i} className="py-2 pr-3">
                      {cellText(cell) ? (
                        <>
                          <span className="tabular font-semibold">{cellText(cell)}</span>
                          {cell.lines.length > 0 && (
                            <span className="block text-sm text-muted">
                              {cell.lines.join(', ')}
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="text-muted">Not listed</span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-line">
                <th scope="row" className="py-2 pr-3 text-left">
                  Total
                </th>
                {r.totals.map((t, i) => (
                  <td key={i} className="tabular py-2 pr-3 font-bold">
                    {cellText(t) ?? 'Not shown'}
                  </td>
                ))}
              </tr>
              <tr className="align-top">
                <th scope="row" className="py-2 pr-3 text-left text-sm font-semibold text-muted">
                  Not included
                </th>
                {r.exclusions.map((x, i) => (
                  <td key={i} className="py-2 pr-3 text-sm">
                    {x ?? <span className="text-muted">Not stated</span>}
                  </td>
                ))}
              </tr>
              <tr className="align-top">
                <th scope="row" className="py-2 pr-3 text-left text-sm font-semibold text-muted">
                  Payment terms
                </th>
                {r.paymentTerms.map((x, i) => (
                  <td key={i} className="py-2 pr-3 text-sm">
                    {x ?? <span className="text-muted">Not stated</span>}
                  </td>
                ))}
              </tr>
              <tr className="align-top">
                <th scope="row" className="py-2 pr-3 text-left text-sm font-semibold text-muted">
                  Details to ask about
                </th>
                {r.missingDetails.map((list, i) => (
                  <td key={i} className="py-2 pr-3 text-sm">
                    {list.length ? (
                      <ul className="ml-4 list-disc">
                        {list.map((m) => (
                          <li key={m}>{m}</li>
                        ))}
                      </ul>
                    ) : (
                      <span className="text-muted">None noticed</span>
                    )}
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
      </Card>
      <QuestionsEditor source={{ type: 'comparison', id: c.id }} />
      <ConfirmDialog
        open={confirm}
        title="Delete this comparison?"
        confirmLabel="Delete"
        loading={pending}
        onConfirm={remove}
        onClose={() => setConfirm(false)}
      >
        The estimates themselves are kept.
      </ConfirmDialog>
    </div>
  );
}
