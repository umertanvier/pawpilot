'use client';
import { useState } from 'react';
import {
  centsToInput,
  parseMoneyToCents,
  type ExpenseCategoryDto,
  type ExpenseDto,
  type ExpenseKind,
} from '@pawpilot/shared';
import { apiFetch } from '@/lib/api-client';
import { useSubmit } from '@/lib/use-submit';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { Dialog } from '../ui/dialog';
import { SelectField, TextField } from '../ui/field';
import { TextAreaField } from '../ui/textarea';
import { MoneyField, todayLocal } from './bits';

export type WalletPet = { id: string; name: string; canManage: boolean };

export interface ExpensePrefill {
  petId?: string | null;
  amountCents?: number | null;
  spentOn?: string | null;
  provider?: string | null;
  description?: string | null;
  categorySlug?: string;
  kind?: ExpenseKind;
  fromReadyDocumentId?: string;
  documentTitle?: string;
  vetEstimateId?: string;
}

/** Add or edit one expense. Amounts are typed as dollars and stored in cents. */
export function ExpenseDialog({
  open,
  onClose,
  onSaved,
  categories,
  pets,
  canShared,
  expense,
  prefill,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: (e: ExpenseDto) => void;
  categories: ExpenseCategoryDto[];
  pets: WalletPet[];
  /** Owners (and family who manage a pet's expenses) can add household-wide costs. */
  canShared: boolean;
  expense?: ExpenseDto | null;
  prefill?: ExpensePrefill | null;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={
        expense
          ? 'Edit expense'
          : prefill?.fromReadyDocumentId
            ? 'Add from document'
            : 'Add expense'
      }
      description={
        prefill?.documentTitle
          ? `Filled in from “${prefill.documentTitle}”. Check each field before you save.`
          : undefined
      }
    >
      {open && (
        <ExpenseForm
          key={expense?.id ?? prefill?.fromReadyDocumentId ?? 'new'}
          onClose={onClose}
          onSaved={onSaved}
          categories={categories}
          pets={pets}
          canShared={canShared}
          expense={expense}
          prefill={prefill}
        />
      )}
    </Dialog>
  );
}

function ExpenseForm({
  onClose,
  onSaved,
  categories,
  pets,
  canShared,
  expense,
  prefill,
}: {
  onClose: () => void;
  onSaved: (e: ExpenseDto) => void;
  categories: ExpenseCategoryDto[];
  pets: WalletPet[];
  canShared: boolean;
  expense?: ExpenseDto | null;
  prefill?: ExpensePrefill | null;
}) {
  const manageable = pets.filter((p) => p.canManage);
  const active = categories.filter((c) => !c.archived || c.id === expense?.categoryId);
  const defaultCat =
    expense?.categoryId ??
    categories.find((c) => c.slug === (prefill?.categorySlug ?? 'vet_visits'))?.id ??
    active[0]?.id ??
    '';
  const [petId, setPetId] = useState<string>(
    expense ? (expense.petId ?? 'shared') : (prefill?.petId ?? manageable[0]?.id ?? 'shared'),
  );
  const [kind, setKind] = useState<ExpenseKind>(expense?.kind ?? prefill?.kind ?? 'actual');
  const [amount, setAmount] = useState(centsToInput(expense?.amountCents ?? prefill?.amountCents));
  const [spentOn, setSpentOn] = useState(expense?.spentOn ?? prefill?.spentOn ?? todayLocal());
  const [categoryId, setCategoryId] = useState(defaultCat);
  const [provider, setProvider] = useState(expense?.provider ?? prefill?.provider ?? '');
  const [description, setDescription] = useState(
    expense?.description ?? prefill?.description ?? '',
  );
  const [paymentNotes, setPaymentNotes] = useState(expense?.paymentNotes ?? '');
  const [amountError, setAmountError] = useState<string | undefined>();

  const { submit, pending, fieldErrors, formError } = useSubmit(null, async (body: object) =>
    expense
      ? apiFetch<ExpenseDto>(`/expenses/${expense.id}`, { method: 'PATCH', body })
      : apiFetch<ExpenseDto>('/expenses', { body }),
  );

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cents = parseMoneyToCents(amount);
    if (cents === null) {
      setAmountError('Enter an amount like 84.50.');
      return;
    }
    setAmountError(undefined);
    const body = {
      petId: petId === 'shared' ? null : petId,
      kind,
      amountCents: cents,
      spentOn,
      categoryId,
      provider: provider.trim() || null,
      description: description.trim() || null,
      paymentNotes: paymentNotes.trim() || null,
      ...(prefill?.fromReadyDocumentId && !expense
        ? { fromReadyDocumentId: prefill.fromReadyDocumentId }
        : {}),
      ...(prefill?.vetEstimateId && !expense ? { vetEstimateId: prefill.vetEstimateId } : {}),
    };
    const saved = await submit(body);
    if (saved) onSaved(saved);
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      {formError && <Alert tone="danger">{formError.message}</Alert>}
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-semibold text-ink">Is this paid or expected?</legend>
        <div className="flex flex-wrap gap-2">
          {(['actual', 'estimated'] as const).map((k) => (
            <label
              key={k}
              className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-4 text-[15px] font-semibold ${kind === k ? 'border-primary bg-peach text-ink' : 'border-line text-ink'}`}
            >
              <input
                type="radio"
                name="kind"
                value={k}
                checked={kind === k}
                onChange={() => setKind(k)}
                className="accent-[var(--pp-primary)]"
              />
              {k === 'actual' ? 'Paid' : 'Estimated (not paid yet)'}
            </label>
          ))}
        </div>
        {kind === 'estimated' && (
          <p className="text-sm text-muted">
            Estimated costs are shown separately and never count toward what you’ve spent.
          </p>
        )}
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <MoneyField
          label="Amount (USD)"
          value={amount}
          onChange={setAmount}
          error={amountError ?? fieldErrors.amountCents}
          required
        />
        <TextField
          label={kind === 'actual' ? 'Date paid' : 'Expected date'}
          type="date"
          value={spentOn}
          max={kind === 'actual' ? todayLocal() : undefined}
          onChange={(e) => setSpentOn(e.target.value)}
          error={fieldErrors.spentOn}
          required
        />
        <SelectField
          label="Pet"
          value={petId}
          onChange={(e) => setPetId(e.target.value)}
          error={fieldErrors.petId}
        >
          {manageable.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
          {expense?.petId && !manageable.some((p) => p.id === expense.petId) && (
            <option value={expense.petId}>{expense.petName}</option>
          )}
          {(canShared || expense?.petId === null) && (
            <option value="shared">Shared (not one pet)</option>
          )}
        </SelectField>
        <SelectField
          label="Category"
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
          error={fieldErrors.categoryId}
        >
          {active.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </SelectField>
      </div>
      <TextField
        label="Paid to (optional)"
        placeholder="Clinic, store or groomer"
        value={provider}
        onChange={(e) => setProvider(e.target.value)}
        error={fieldErrors.provider}
        maxLength={160}
      />
      <TextField
        label="What it was for (optional)"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        error={fieldErrors.description}
        maxLength={1000}
      />
      <TextAreaField
        label="Payment notes (optional)"
        hint="For example: paid by card, split with a roommate, or reimbursement pending."
        rows={2}
        value={paymentNotes}
        onChange={(e) => setPaymentNotes(e.target.value)}
        error={fieldErrors.paymentNotes}
        maxLength={1000}
      />
      {expense?.receiptTitle && (
        <p className="text-sm text-muted">Receipt: {expense.receiptTitle}</p>
      )}
      <div className="flex flex-wrap justify-end gap-3 pt-2">
        <Button type="button" variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" loading={pending}>
          {expense ? 'Save changes' : 'Add expense'}
        </Button>
      </div>
    </form>
  );
}
