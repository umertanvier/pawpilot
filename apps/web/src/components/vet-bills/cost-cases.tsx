'use client';
import { Calculator, Pencil, Plus, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  centsToInput,
  formatMoney,
  parseMoneyToCents,
  type CostCaseDto,
  type Figure,
  type FigureSource,
} from '@pawpilot/shared';
import { apiFetch, ApiClientError } from '@/lib/api-client';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { Card, CardHeader } from '../ui/card';
import { ConfirmDialog } from '../ui/confirm-dialog';
import { Dialog } from '../ui/dialog';
import { EmptyState } from '../ui/empty-state';
import { SelectField, TextField } from '../ui/field';
import { TextAreaField } from '../ui/textarea';
import { MoneyField } from '../money/bits';

const SOURCE_LABEL: Record<FigureSource, string> = {
  linked_estimate: 'from the linked estimate',
  linked_invoice: 'from the linked bill',
  linked_claim: 'from the linked insurance claim',
  linked_application: 'from the linked application',
  you_entered: 'you entered it',
  none: '',
};

type Opt = { id: string; petId: string | null; label: string };

export function CostCases({
  cases,
  pets,
  estimates,
  invoices,
  claims,
  applications,
}: {
  cases: CostCaseDto[];
  pets: { id: string; name: string }[];
  estimates: Opt[];
  invoices: Opt[];
  claims: Opt[] | null;
  applications: Opt[];
}) {
  const router = useRouter();
  const [dialog, setDialog] = useState<CostCaseDto | 'new' | null>(null);
  const [deleting, setDeleting] = useState<CostCaseDto | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function remove() {
    if (!deleting) return;
    setPending(true);
    try {
      await apiFetch(`/cost-cases/${deleting.id}`, { method: 'DELETE' });
      setDeleting(null);
      setNotice('Removed.');
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : 'Couldn’t remove it.');
    } finally {
      setPending(false);
    }
  }

  const line = (label: string, f: Figure, minus = false) => (
    <div className="flex items-baseline justify-between gap-3 py-1.5">
      <dt className="text-[15px]">
        {label}
        {f.source !== 'none' && (
          <span className="block text-xs text-muted">
            {SOURCE_LABEL[f.source]}
            {f.basis === 'estimate' ? ' · estimate' : ''}
          </span>
        )}
      </dt>
      <dd className="tabular text-[15px] font-semibold">
        {f.cents == null ? (
          <span className="font-normal text-muted">—</span>
        ) : (
          `${minus ? '− ' : ''}${formatMoney(f.cents)}`
        )}
      </dd>
    </div>
  );

  return (
    <div className="flex flex-col gap-6">
      {notice && <Alert tone="success">{notice}</Alert>}
      {error && <Alert tone="danger">{error}</Alert>}
      <Card>
        <CardHeader
          title="What you’ll pay"
          description="Link an estimate or bill, an insurance claim and any assistance, and see what’s left. Every figure shows where it came from."
          action={
            pets.length > 0 && (
              <Button
                size="sm"
                onClick={() => setDialog('new')}
                icon={<Plus className="size-4" aria-hidden />}
              >
                Work one out
              </Button>
            )
          }
        />
        {cases.length === 0 && (
          <EmptyState
            icon={<Calculator className="size-5" aria-hidden />}
            title="Nothing worked out yet"
          >
            Start with an estimate for an upcoming procedure, or a bill you’re paying off.
          </EmptyState>
        )}
      </Card>
      {cases.map((c) => (
        <Card key={c.id} id={`case-${c.id}`}>
          <CardHeader
            title={c.title}
            description={c.petName}
            action={
              c.canEdit && (
                <div className="flex gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setDialog(c)}
                    icon={<Pencil className="size-4" aria-hidden />}
                  >
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setDeleting(c)}
                    icon={<Trash2 className="size-4" aria-hidden />}
                  >
                    Remove
                  </Button>
                </div>
              )
            }
          />
          <dl className="divide-y divide-line">
            {line('Estimated cost', c.outOfPocket.estimated)}
            {line('Final bill', c.outOfPocket.billed)}
            {line('Insurance reimbursement received', c.outOfPocket.insuranceReimbursed, true)}
            {line('Assistance received', c.outOfPocket.assistanceReceived, true)}
            <div className="flex items-baseline justify-between gap-3 pt-3">
              <dt className="text-base font-bold">Left for you to pay</dt>
              <dd className="tabular text-2xl font-extrabold">
                {c.outOfPocket.remainingCents == null
                  ? '—'
                  : formatMoney(c.outOfPocket.remainingCents)}
              </dd>
            </div>
          </dl>
          <p className="mt-2 text-sm text-muted">{c.outOfPocket.note}</p>
          {c.outOfPocket.paid.cents != null && (
            <p className="mt-1 text-sm">
              You’ve noted paying{' '}
              <span className="tabular font-semibold">{formatMoney(c.outOfPocket.paid.cents)}</span>{' '}
              so far.
            </p>
          )}
          {c.notes && <p className="mt-2 text-[15px] text-muted">{c.notes}</p>}
        </Card>
      ))}
      <Dialog
        open={dialog !== null}
        onClose={() => setDialog(null)}
        wide
        title={dialog === 'new' ? 'Work out what you’ll pay' : 'Edit'}
      >
        {dialog && (
          <CaseForm
            c={dialog === 'new' ? null : dialog}
            pets={pets}
            estimates={estimates}
            invoices={invoices}
            claims={claims}
            applications={applications}
            onCancel={() => setDialog(null)}
            onSaved={() => {
              setDialog(null);
              setNotice('Saved.');
              router.refresh();
            }}
          />
        )}
      </Dialog>
      <ConfirmDialog
        open={deleting !== null}
        title="Remove this?"
        confirmLabel="Remove"
        loading={pending}
        onConfirm={remove}
        onClose={() => setDeleting(null)}
      >
        Only this calculation is removed — the linked estimate, bill, claim and application stay.
      </ConfirmDialog>
    </div>
  );
}

function CaseForm({
  c,
  pets,
  estimates,
  invoices,
  claims,
  applications,
  onCancel,
  onSaved,
}: {
  c: CostCaseDto | null;
  pets: { id: string; name: string }[];
  estimates: Opt[];
  invoices: Opt[];
  claims: Opt[] | null;
  applications: Opt[];
  onCancel: () => void;
  onSaved: () => void;
}) {
  const [petId, setPetId] = useState(c?.petId ?? pets[0]?.id ?? '');
  const [f, setF] = useState({
    title: c?.title ?? '',
    estimateId: c?.estimateId ?? '',
    finalInvoiceId: c?.finalInvoiceId ?? '',
    insuranceClaimId: c?.insuranceClaimId ?? '',
    assistanceApplicationId: c?.assistanceApplicationId ?? '',
    estimated: centsToInput(c?.manual.estimatedCents),
    billed: centsToInput(c?.manual.billedCents),
    insurance: centsToInput(c?.manual.insuranceReimbursedCents),
    assistance: centsToInput(c?.manual.assistanceReceivedCents),
    paid: centsToInput(c?.manual.paidCents),
    notes: c?.notes ?? '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));
  const mine = (o: Opt[]) => o.filter((x) => x.petId === petId);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    const m = (k: string, v: string) => {
      if (!v.trim()) return null;
      const n = parseMoneyToCents(v);
      if (n === null) errs[k] = 'Enter an amount like 1,250.';
      return n;
    };
    if (!f.title.trim()) errs.title = 'Give it a short name.';
    const body = {
      ...(c ? {} : { petId }),
      title: f.title.trim(),
      estimateId: f.estimateId || null,
      finalInvoiceId: f.finalInvoiceId || null,
      insuranceClaimId: f.insuranceClaimId || null,
      assistanceApplicationId: f.assistanceApplicationId || null,
      estimatedCents: m('estimated', f.estimated),
      billedCents: m('billed', f.billed),
      insuranceReimbursedCents: m('insurance', f.insurance),
      assistanceReceivedCents: m('assistance', f.assistance),
      paidCents: m('paid', f.paid),
      notes: f.notes.trim() || null,
    };
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setPending(true);
    setFormError(null);
    try {
      if (c) await apiFetch(`/cost-cases/${c.id}`, { method: 'PATCH', body });
      else await apiFetch('/cost-cases', { body });
      onSaved();
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrors(err.fields);
        setFormError(err.message);
      } else setFormError('Couldn’t save it.');
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-5" noValidate>
      {formError && <Alert tone="danger">{formError}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        {!c && (
          <SelectField
            label="Pet"
            value={petId}
            onChange={(e) => {
              setPetId(e.target.value);
              setF((x) => ({ ...x, estimateId: '', finalInvoiceId: '', insuranceClaimId: '' }));
            }}
          >
            {pets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </SelectField>
        )}
        <TextField
          label="Short name"
          placeholder="Knee surgery"
          value={f.title}
          onChange={(e) => set('title', e.target.value)}
          error={errors.title}
          maxLength={120}
        />
      </div>
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-semibold">
          Link what you have (figures come from these)
        </legend>
        <SelectField
          label="Estimate"
          value={f.estimateId}
          onChange={(e) => set('estimateId', e.target.value)}
          error={errors.estimateId}
        >
          <option value="">None</option>
          {mine(estimates).map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Final bill"
          value={f.finalInvoiceId}
          onChange={(e) => set('finalInvoiceId', e.target.value)}
          error={errors.finalInvoiceId}
        >
          <option value="">None</option>
          {mine(invoices).map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </SelectField>
        {claims && (
          <SelectField
            label="Insurance claim"
            value={f.insuranceClaimId}
            onChange={(e) => set('insuranceClaimId', e.target.value)}
            error={errors.insuranceClaimId}
          >
            <option value="">None</option>
            {mine(claims).map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </SelectField>
        )}
        <SelectField
          label="Assistance application"
          value={f.assistanceApplicationId}
          onChange={(e) => set('assistanceApplicationId', e.target.value)}
          error={errors.assistanceApplicationId}
        >
          <option value="">None</option>
          {applications
            .filter((a) => !a.petId || a.petId === petId)
            .map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
        </SelectField>
      </fieldset>
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-1 text-sm font-semibold">Or enter amounts yourself</legend>
        <p className="text-sm text-muted sm:col-span-2">
          An amount you enter here is used instead of the linked one.
        </p>
        <MoneyField
          label="Estimated cost"
          value={f.estimated}
          onChange={(v) => set('estimated', v)}
          error={errors.estimated}
        />
        <MoneyField
          label="Final bill"
          value={f.billed}
          onChange={(v) => set('billed', v)}
          error={errors.billed}
        />
        <MoneyField
          label="Insurance reimbursement received"
          value={f.insurance}
          onChange={(v) => set('insurance', v)}
          error={errors.insurance}
        />
        <MoneyField
          label="Assistance received"
          value={f.assistance}
          onChange={(v) => set('assistance', v)}
          error={errors.assistance}
        />
        <MoneyField
          label="Paid so far (optional)"
          value={f.paid}
          onChange={(v) => set('paid', v)}
          error={errors.paid}
        />
      </fieldset>
      <TextAreaField
        label="Notes (optional)"
        rows={2}
        value={f.notes}
        onChange={(e) => set('notes', e.target.value)}
        maxLength={4000}
      />
      <div className="flex justify-end gap-3">
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" loading={pending}>
          Save
        </Button>
      </div>
    </form>
  );
}
