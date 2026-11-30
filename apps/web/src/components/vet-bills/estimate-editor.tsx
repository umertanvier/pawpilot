'use client';
import { Plus, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  DOC_KINDS,
  DOC_KIND_LABEL,
  ITEM_CATEGORIES,
  ITEM_CATEGORY_LABEL,
  centsToInput,
  classifyCharge,
  formatMoney,
  parseMoneyToCents,
  type BillDocKind,
  type EstimateDto,
  type ItemCategory,
} from '@pawpilot/shared';
import { apiFetch, ApiClientError } from '@/lib/api-client';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { SelectField, TextField } from '../ui/field';
import { TextAreaField } from '../ui/textarea';
import { MoneyField } from '../money/bits';

type Row = {
  key: string;
  id?: string;
  description: string;
  category: ItemCategory;
  categoryTouched: boolean;
  ranged: boolean;
  amount: string;
  low: string;
  high: string;
  quantity: string;
  isOptional: boolean;
};

const rowFrom = (i: EstimateDto['items'][number]): Row => ({
  key: i.id,
  id: i.id,
  description: i.description,
  category: i.category,
  categoryTouched: true,
  ranged: i.amountLowCents != null || i.amountHighCents != null,
  amount: centsToInput(i.amountCents),
  low: centsToInput(i.amountLowCents),
  high: centsToInput(i.amountHighCents),
  quantity: i.quantity?.toString() ?? '',
  isOptional: Boolean(i.isOptional),
});
const blank = (): Row => ({
  key: Math.random().toString(36).slice(2),
  description: '',
  category: 'other',
  categoryTouched: false,
  ranged: false,
  amount: '',
  low: '',
  high: '',
  quantity: '',
  isOptional: false,
});

/** Type in an estimate or bill line by line, exactly as it's written. */
export function EstimateEditor({
  estimate,
  pets,
  related,
  onCancel,
}: {
  estimate?: EstimateDto;
  pets: { id: string; name: string }[];
  /** Estimates this bill can be compared with (same pet). */
  related: { id: string; petId: string; label: string }[];
  onCancel?: () => void;
}) {
  const router = useRouter();
  const [petId, setPetId] = useState(estimate?.petId ?? pets[0]?.id ?? '');
  const [docKind, setDocKind] = useState<BillDocKind>(estimate?.docKind ?? 'estimate');
  const [f, setF] = useState({
    title: estimate?.title ?? '',
    clinicName: estimate?.clinicName ?? '',
    documentDate: estimate?.documentDate ?? '',
    total: centsToInput(estimate?.totalCents),
    totalLow: centsToInput(estimate?.totalLowCents),
    totalHigh: centsToInput(estimate?.totalHighCents),
    tax: centsToInput(estimate?.taxCents),
    fees: centsToInput(estimate?.feesCents),
    discount: centsToInput(estimate?.discountCents),
    exclusions: estimate?.exclusions ?? '',
    paymentTerms: estimate?.paymentTerms ?? '',
    notes: estimate?.notes ?? '',
    relatedEstimateId: estimate?.relatedEstimateId ?? '',
  });
  const [totalRanged, setTotalRanged] = useState(
    estimate?.totalLowCents != null || estimate?.totalHighCents != null,
  );
  const [rows, setRows] = useState<Row[]>(
    estimate?.items.length ? estimate.items.map(rowFrom) : [blank()],
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const setRow = (key: string, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const relatedOptions = related.filter((r) => r.petId === petId && r.id !== estimate?.id);
  const itemsSum = rows.reduce(
    (a, r) =>
      a + (r.ranged ? (parseMoneyToCents(r.high) ?? 0) : (parseMoneyToCents(r.amount) ?? 0)),
    0,
  );

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    const m = (k: string, v: string) => {
      if (!v.trim()) return null;
      const c = parseMoneyToCents(v);
      if (c === null) errs[k] = 'Enter an amount like 120.50.';
      return c;
    };
    const items = rows
      .filter((r) => r.description.trim() || r.amount.trim() || r.low.trim() || r.high.trim())
      .map((r) => {
        if (!r.description.trim()) errs[`row-${r.key}`] = 'Describe the line as it’s written.';
        const qty = r.quantity.trim() ? Number(r.quantity) : null;
        if (qty !== null && (!Number.isFinite(qty) || qty < 0))
          errs[`qty-${r.key}`] = 'Enter a number.';
        return {
          ...(r.id ? { id: r.id } : {}),
          description: r.description.trim(),
          category: r.category,
          quantity: qty,
          amountCents: r.ranged ? null : m(`amt-${r.key}`, r.amount),
          amountLowCents: r.ranged ? m(`low-${r.key}`, r.low) : null,
          amountHighCents: r.ranged ? m(`high-${r.key}`, r.high) : null,
          isOptional: r.isOptional || null,
        };
      });
    const body = {
      ...(estimate ? {} : { petId }),
      docKind,
      title: f.title.trim() || null,
      clinicName: f.clinicName.trim() || null,
      documentDate: f.documentDate || null,
      totalCents: totalRanged ? null : m('total', f.total),
      totalLowCents: totalRanged ? m('totalLow', f.totalLow) : null,
      totalHighCents: totalRanged ? m('totalHigh', f.totalHigh) : null,
      taxCents: m('tax', f.tax),
      feesCents: m('fees', f.fees),
      discountCents: m('discount', f.discount),
      exclusions: f.exclusions.trim() || null,
      paymentTerms: f.paymentTerms.trim() || null,
      notes: f.notes.trim() || null,
      relatedEstimateId: docKind !== 'estimate' && f.relatedEstimateId ? f.relatedEstimateId : null,
      items,
    };
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setPending(true);
    setFormError(null);
    try {
      const saved = estimate
        ? await apiFetch<EstimateDto>(`/vet-estimates/${estimate.id}`, { method: 'PATCH', body })
        : await apiFetch<EstimateDto>('/vet-estimates', { body });
      router.push(`/vet-bills/estimates/${saved.id}${estimate ? '?saved=1' : ''}`);
      router.refresh();
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrors(err.fields);
        setFormError(err.message);
      } else setFormError('Couldn’t save it.');
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-6" noValidate>
      {formError && <Alert tone="danger">{formError}</Alert>}
      <section className="grid gap-4 sm:grid-cols-2">
        {!estimate && (
          <SelectField
            label="Pet"
            value={petId}
            onChange={(e) => setPetId(e.target.value)}
            error={errors.petId}
          >
            {pets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </SelectField>
        )}
        <SelectField
          label="What is it?"
          value={docKind}
          onChange={(e) => setDocKind(e.target.value as BillDocKind)}
        >
          {DOC_KINDS.map((k) => (
            <option key={k} value={k}>
              {DOC_KIND_LABEL[k]}
            </option>
          ))}
        </SelectField>
        <TextField
          label="Clinic or hospital"
          value={f.clinicName}
          onChange={(e) => set('clinicName', e.target.value)}
          maxLength={160}
        />
        <TextField
          label="Date on the document"
          type="date"
          value={f.documentDate}
          onChange={(e) => set('documentDate', e.target.value)}
        />
        <TextField
          label="Short name (optional)"
          placeholder="Dental cleaning, knee surgery…"
          value={f.title}
          onChange={(e) => set('title', e.target.value)}
          maxLength={120}
        />
        {docKind !== 'estimate' && (
          <SelectField
            label="Compare with an earlier estimate (optional)"
            value={f.relatedEstimateId}
            onChange={(e) => set('relatedEstimateId', e.target.value)}
          >
            <option value="">None</option>
            {relatedOptions.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </SelectField>
        )}
      </section>

      <section aria-labelledby="lines-h" className="flex flex-col gap-3">
        <div>
          <h2 id="lines-h" className="text-base font-bold">
            Lines
          </h2>
          <p className="text-sm text-muted">
            Copy each line as it’s written. PawPilot suggests the kind of charge; change it if it’s
            wrong.
          </p>
        </div>
        <ol className="flex flex-col gap-3">
          {rows.map((r, i) => (
            <li key={r.key} className="rounded-lg border border-line p-3">
              <div className="grid gap-3 sm:grid-cols-[1fr_200px]">
                <TextField
                  label={`Line ${i + 1}`}
                  value={r.description}
                  error={errors[`row-${r.key}`]}
                  maxLength={300}
                  onChange={(e) =>
                    setRow(r.key, {
                      description: e.target.value,
                      ...(r.categoryTouched ? {} : { category: classifyCharge(e.target.value) }),
                    })
                  }
                />
                <SelectField
                  label="Kind of charge"
                  value={r.category}
                  onChange={(e) =>
                    setRow(r.key, {
                      category: e.target.value as ItemCategory,
                      categoryTouched: true,
                    })
                  }
                >
                  {ITEM_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {ITEM_CATEGORY_LABEL[c]}
                    </option>
                  ))}
                </SelectField>
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-4">
                {r.ranged ? (
                  <>
                    <MoneyField
                      label="From"
                      value={r.low}
                      onChange={(v) => setRow(r.key, { low: v })}
                      error={errors[`low-${r.key}`]}
                    />
                    <MoneyField
                      label="To"
                      value={r.high}
                      onChange={(v) => setRow(r.key, { high: v })}
                      error={errors[`high-${r.key}`]}
                    />
                  </>
                ) : (
                  <div className="sm:col-span-2">
                    <MoneyField
                      label={r.category === 'discount' ? 'Discount amount' : 'Amount'}
                      value={r.amount}
                      onChange={(v) => setRow(r.key, { amount: v })}
                      error={errors[`amt-${r.key}`]}
                    />
                  </div>
                )}
                <TextField
                  label="Quantity (optional)"
                  inputMode="decimal"
                  value={r.quantity}
                  onChange={(e) => setRow(r.key, { quantity: e.target.value })}
                  error={errors[`qty-${r.key}`]}
                />
                <div className="flex flex-col justify-end gap-2 pb-1 text-sm">
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      className="size-4 accent-[var(--pp-primary)]"
                      checked={r.ranged}
                      onChange={(e) => setRow(r.key, { ranged: e.target.checked })}
                    />{' '}
                    Shown as a range
                  </label>
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      className="size-4 accent-[var(--pp-primary)]"
                      checked={r.isOptional}
                      onChange={(e) => setRow(r.key, { isOptional: e.target.checked })}
                    />{' '}
                    Marked optional
                  </label>
                </div>
              </div>
              {rows.length > 1 && (
                <div className="mt-2 text-right">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
                    icon={<Trash2 className="size-4" aria-hidden />}
                  >
                    Remove line {i + 1}
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button
            type="button"
            variant="secondary"
            onClick={() => setRows((rs) => [...rs, blank()])}
            icon={<Plus className="size-4" aria-hidden />}
          >
            Add a line
          </Button>
          <p className="tabular text-[15px] text-muted">
            Lines add up to {formatMoney(itemsSum)}
            {rows.some((r) => r.ranged) ? ' (using the high end of ranges)' : ''}
          </p>
        </div>
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="text-base font-bold">Totals as printed</h2>
        <label className="inline-flex items-center gap-2 text-[15px]">
          <input
            type="checkbox"
            className="size-4 accent-[var(--pp-primary)]"
            checked={totalRanged}
            onChange={(e) => setTotalRanged(e.target.checked)}
          />{' '}
          The total is a range
        </label>
        <div className="grid gap-4 sm:grid-cols-3">
          {totalRanged ? (
            <>
              <MoneyField
                label="Total from"
                value={f.totalLow}
                onChange={(v) => set('totalLow', v)}
                error={errors.totalLow ?? errors.totalLowCents}
              />
              <MoneyField
                label="Total to"
                value={f.totalHigh}
                onChange={(v) => set('totalHigh', v)}
                error={errors.totalHigh ?? errors.totalHighCents}
              />
            </>
          ) : (
            <MoneyField
              label="Total"
              value={f.total}
              onChange={(v) => set('total', v)}
              error={errors.total}
            />
          )}
          <MoneyField
            label="Tax (optional)"
            value={f.tax}
            onChange={(v) => set('tax', v)}
            error={errors.tax}
          />
          <MoneyField
            label="Fees (optional)"
            value={f.fees}
            onChange={(v) => set('fees', v)}
            error={errors.fees}
          />
          <MoneyField
            label="Discount (optional)"
            value={f.discount}
            onChange={(v) => set('discount', v)}
            error={errors.discount}
          />
        </div>
        <TextAreaField
          label="What it says isn’t included (optional)"
          rows={2}
          value={f.exclusions}
          onChange={(e) => set('exclusions', e.target.value)}
          maxLength={2000}
        />
        <TextAreaField
          label="Payment terms (optional)"
          hint="For example: 50% deposit at drop-off."
          rows={2}
          value={f.paymentTerms}
          onChange={(e) => set('paymentTerms', e.target.value)}
          maxLength={1000}
        />
        <TextAreaField
          label="Your notes (optional)"
          rows={2}
          value={f.notes}
          onChange={(e) => set('notes', e.target.value)}
          maxLength={4000}
        />
      </section>

      <div className="flex flex-wrap justify-end gap-3">
        {onCancel && (
          <Button type="button" variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button type="submit" loading={pending}>
          {estimate ? 'Save changes' : 'Save and explain'}
        </Button>
      </div>
    </form>
  );
}
