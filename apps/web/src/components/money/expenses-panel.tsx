'use client';
import { Download, FileText, Pencil, Plus, Receipt, Tags, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  EXPENSE_KIND_LABEL,
  formatMoney,
  type ExpenseCategoryDto,
  type ExpenseDto,
} from '@pawpilot/shared';
import { apiFetch, ApiClientError } from '@/lib/api-client';
import { shortDate } from '@/lib/format';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { ConfirmDialog } from '../ui/confirm-dialog';
import { Dialog } from '../ui/dialog';
import { EmptyState } from '../ui/empty-state';
import { SelectField, TextField } from '../ui/field';
import { SourceTag } from './bits';
import { ExpenseDialog, type WalletPet } from './expense-form';

interface ListResult {
  data: ExpenseDto[];
  total: number;
  actualCents: number;
  estimatedCents: number;
}
type Filters = {
  petId: string;
  categoryId: string;
  kind: string;
  from: string;
  to: string;
  q: string;
  sort: string;
};
const EMPTY: Filters = {
  petId: '',
  categoryId: '',
  kind: '',
  from: '',
  to: '',
  q: '',
  sort: 'date_desc',
};
const PAGE = 50;

function toQuery(f: Filters, extra: Record<string, string> = {}) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v) q.set(k, v);
  for (const [k, v] of Object.entries(extra)) q.set(k, v);
  return q;
}

export function ExpensesPanel({
  initial,
  categories: initialCategories,
  pets,
  canShared,
  canAdd,
  isOwner,
}: {
  initial: ListResult;
  categories: ExpenseCategoryDto[];
  pets: WalletPet[];
  canShared: boolean;
  canAdd: boolean;
  isOwner: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [filters, setFilters] = useState<Filters>(EMPTY);
  const [list, setList] = useState<ListResult>(initial);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [categories, setCategories] = useState(initialCategories);
  const [editing, setEditing] = useState<ExpenseDto | null>(
    () => initial.data.find((e) => e.id === sp.get('expense')) ?? null,
  );
  const [adding, setAdding] = useState(sp.get('new') === '1');
  const [deleting, setDeleting] = useState<ExpenseDto | null>(null);
  const [deletePending, setDeletePending] = useState(false);
  const [managing, setManaging] = useState(false);
  const first = useRef(true);

  const load = useCallback(async (f: Filters, offset = 0) => {
    setLoading(true);
    setError(null);
    try {
      const r = await apiFetch<ListResult>(
        `/expenses?${toQuery(f, { limit: String(PAGE), offset: String(offset) })}`,
      );
      setList((cur) => (offset ? { ...r, data: [...cur.data, ...r.data] } : r));
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : 'Couldn’t load expenses.');
    } finally {
      setLoading(false);
    }
  }, []);

  // Re-query when filters change (search is debounced).
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const t = setTimeout(() => void load(filters), filters.q ? 300 : 0);
    return () => clearTimeout(t);
  }, [filters, load]);

  // Deep link: /wallet/expenses?expense=<id> opens it.
  const linked = sp.get('expense');
  useEffect(() => {
    if (!linked || initial.data.some((e) => e.id === linked)) return;
    apiFetch<ExpenseDto>(`/expenses/${linked}`)
      .then(setEditing)
      .catch(() => setError('That expense couldn’t be found. It may have been deleted.'));
  }, [linked, initial.data]);

  const clearLink = () => {
    if (!sp.get('expense') && !sp.get('new')) return;
    router.replace(pathname, { scroll: false });
  };
  const set = (k: keyof Filters, v: string) => setFilters((f) => ({ ...f, [k]: v }));
  const filtered = Object.entries(filters).some(([k, v]) => k !== 'sort' && v);
  const year = new Date().getFullYear();
  const exportHref = (format: 'csv' | 'pdf') => {
    const q = toQuery({ ...filters, q: '', sort: '' }, { format });
    q.delete('q');
    q.delete('sort');
    return `/api/v1/expenses/export?${q}`;
  };

  async function confirmDelete() {
    if (!deleting) return;
    setDeletePending(true);
    try {
      await apiFetch(`/expenses/${deleting.id}`, { method: 'DELETE' });
      setNotice('Expense deleted.');
      setDeleting(null);
      await load(filters);
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : 'Couldn’t delete it.');
    } finally {
      setDeletePending(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {notice && <Alert tone="success">{notice}</Alert>}
      {error && <Alert tone="danger">{error}</Alert>}
      <Card>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold tracking-tight text-ink">Expenses</h2>
          <div className="flex flex-wrap gap-2">
            <a
              href={exportHref('csv')}
              className="inline-flex min-h-9 items-center gap-2 rounded-full border border-line bg-surface px-3.5 text-sm font-semibold text-ink hover:bg-surface-muted"
            >
              <Download className="size-4" aria-hidden /> CSV
            </a>
            <a
              href={exportHref('pdf')}
              className="inline-flex min-h-9 items-center gap-2 rounded-full border border-line bg-surface px-3.5 text-sm font-semibold text-ink hover:bg-surface-muted"
            >
              <FileText className="size-4" aria-hidden /> PDF report
            </a>
            {(isOwner || canShared) && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setManaging(true)}
                icon={<Tags className="size-4" aria-hidden />}
              >
                Categories
              </Button>
            )}
            {canAdd && (
              <Button
                size="sm"
                onClick={() => setAdding(true)}
                icon={<Plus className="size-4" aria-hidden />}
              >
                Add expense
              </Button>
            )}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <TextField
            label="Search"
            placeholder="Clinic, store or note"
            value={filters.q}
            onChange={(e) => set('q', e.target.value)}
            type="search"
          />
          <SelectField
            label="Pet"
            value={filters.petId}
            onChange={(e) => set('petId', e.target.value)}
          >
            <option value="">All pets</option>
            {pets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
            <option value="shared">Shared costs</option>
          </SelectField>
          <SelectField
            label="Category"
            value={filters.categoryId}
            onChange={(e) => set('categoryId', e.target.value)}
          >
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.archived ? ' (archived)' : ''}
              </option>
            ))}
          </SelectField>
          <SelectField
            label="Paid or estimated"
            value={filters.kind}
            onChange={(e) => set('kind', e.target.value)}
          >
            <option value="">Both</option>
            <option value="actual">Paid</option>
            <option value="estimated">Estimated</option>
          </SelectField>
          <TextField
            label="From"
            type="date"
            value={filters.from}
            onChange={(e) => set('from', e.target.value)}
          />
          <TextField
            label="To"
            type="date"
            value={filters.to}
            onChange={(e) => set('to', e.target.value)}
          />
          <SelectField
            label="Sort by"
            value={filters.sort}
            onChange={(e) => set('sort', e.target.value)}
          >
            <option value="date_desc">Newest first</option>
            <option value="date_asc">Oldest first</option>
            <option value="amount_desc">Largest amount</option>
            <option value="amount_asc">Smallest amount</option>
          </SelectField>
          {filtered && (
            <div className="flex items-end">
              <Button variant="ghost" onClick={() => setFilters(EMPTY)}>
                Clear filters
              </Button>
            </div>
          )}
        </div>

        <p className="mt-5 text-[15px] text-muted" aria-live="polite">
          {list.total} {list.total === 1 ? 'expense' : 'expenses'} ·{' '}
          <span className="font-semibold text-ink">{formatMoney(list.actualCents)} paid</span>
          {list.estimatedCents > 0 && <> · {formatMoney(list.estimatedCents)} estimated</>}
        </p>

        <div aria-busy={loading || undefined} className={`mt-3 ${loading ? 'opacity-60' : ''}`}>
          {list.data.length === 0 ? (
            <EmptyState
              icon={<Receipt className="size-5" aria-hidden />}
              title={filtered ? 'No expenses match' : 'No expenses yet'}
            >
              {filtered
                ? 'Try a different search or clear the filters.'
                : 'Add vet bills, food, grooming, supplies — anything your pets cost.'}
            </EmptyState>
          ) : (
            <ul className="flex flex-col divide-y divide-line">
              {list.data.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                  <div className="min-w-0 flex-1 basis-60">
                    <p className="truncate text-[15px] font-semibold text-ink">
                      {e.description || e.provider || e.categoryName}
                    </p>
                    <p className="text-sm text-muted">
                      {shortDate(e.spentOn, year)} · {e.categoryName} · {e.petName ?? 'Shared'}
                      {e.provider && e.description ? ` · ${e.provider}` : ''}
                    </p>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {e.kind === 'estimated' && (
                        <SourceTag>{EXPENSE_KIND_LABEL.estimated}</SourceTag>
                      )}
                      {e.provenance === 'document_confirmed' && (
                        <SourceTag>From a confirmed document</SourceTag>
                      )}
                      {e.receiptDocumentId && (
                        <Link
                          href={`/inbox/${e.receiptDocumentId}`}
                          className="text-xs font-semibold text-primary-strong underline"
                        >
                          Receipt: {e.receiptTitle}
                        </Link>
                      )}
                    </div>
                  </div>
                  <p className="tabular w-28 shrink-0 text-right text-[15px] font-bold text-ink">
                    {formatMoney(e.amountCents, e.currency)}
                  </p>
                  {e.canEdit && (
                    <div className="flex shrink-0 gap-1">
                      <button
                        type="button"
                        onClick={() => setEditing(e)}
                        className="grid size-10 place-items-center rounded-md text-ink hover:bg-surface-muted"
                      >
                        <Pencil className="size-4" aria-hidden />
                        <span className="sr-only">Edit {e.description || e.categoryName}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleting(e)}
                        className="grid size-10 place-items-center rounded-md text-danger hover:bg-danger-bg"
                      >
                        <Trash2 className="size-4" aria-hidden />
                        <span className="sr-only">Delete {e.description || e.categoryName}</span>
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          {list.data.length < list.total && (
            <div className="mt-4">
              <Button
                variant="secondary"
                loading={loading}
                onClick={() => load(filters, list.data.length)}
              >
                Show more
              </Button>
            </div>
          )}
        </div>
      </Card>

      <ExpenseDialog
        open={adding || Boolean(editing?.canEdit)}
        onClose={() => {
          setAdding(false);
          setEditing(null);
          clearLink();
        }}
        onSaved={(e) => {
          setNotice(
            editing ? 'Changes saved.' : `Added ${formatMoney(e.amountCents, e.currency)}.`,
          );
          setAdding(false);
          setEditing(null);
          clearLink();
          void load(filters);
          router.refresh();
        }}
        categories={categories}
        pets={pets}
        canShared={canShared}
        expense={editing?.canEdit ? editing : null}
      />
      {editing && !editing.canEdit && (
        <Dialog
          open
          onClose={() => {
            setEditing(null);
            clearLink();
          }}
          title={editing.description || editing.categoryName}
        >
          <dl className="grid gap-3 sm:grid-cols-2">
            <div>
              <dt className="text-sm text-muted">Amount</dt>
              <dd className="font-semibold">
                {formatMoney(editing.amountCents, editing.currency)} (
                {EXPENSE_KIND_LABEL[editing.kind]})
              </dd>
            </div>
            <div>
              <dt className="text-sm text-muted">Date</dt>
              <dd className="font-semibold">{shortDate(editing.spentOn, year)}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted">Category</dt>
              <dd className="font-semibold">{editing.categoryName}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted">Pet</dt>
              <dd className="font-semibold">{editing.petName ?? 'Shared'}</dd>
            </div>
            {editing.provider && (
              <div>
                <dt className="text-sm text-muted">Paid to</dt>
                <dd className="font-semibold">{editing.provider}</dd>
              </div>
            )}
            {editing.paymentNotes && (
              <div className="sm:col-span-2">
                <dt className="text-sm text-muted">Payment notes</dt>
                <dd>{editing.paymentNotes}</dd>
              </div>
            )}
          </dl>
          <p className="mt-4 text-sm text-muted">You can see this expense but not change it.</p>
        </Dialog>
      )}
      <ConfirmDialog
        open={deleting !== null}
        title="Delete this expense?"
        confirmLabel="Delete expense"
        loading={deletePending}
        onConfirm={confirmDelete}
        onClose={() => setDeleting(null)}
      >
        {deleting && (
          <>
            {formatMoney(deleting.amountCents, deleting.currency)} on{' '}
            {shortDate(deleting.spentOn, year)} will be removed from your totals.
            {deleting.receiptDocumentId &&
              ' The receipt stays in your Care Inbox and will be offered again under “Ready to add”.'}
          </>
        )}
      </ConfirmDialog>
      <CategoriesDialog
        open={managing}
        onClose={() => setManaging(false)}
        categories={categories}
        onChange={setCategories}
      />
    </div>
  );
}

function CategoriesDialog({
  open,
  onClose,
  categories,
  onChange,
}: {
  open: boolean;
  onClose: () => void;
  categories: ExpenseCategoryDto[];
  onChange: (c: ExpenseCategoryDto[]) => void;
}) {
  const [name, setName] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [pending, setPending] = useState<string | null>(null);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError('Give the category a name.');
      return;
    }
    setPending('new');
    setError(undefined);
    try {
      const c = await apiFetch<ExpenseCategoryDto>('/expense-categories', { body: { name } });
      onChange([...categories, c]);
      setName('');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Couldn’t add it.');
    } finally {
      setPending(null);
    }
  }
  async function toggle(c: ExpenseCategoryDto) {
    setPending(c.id);
    try {
      const u = await apiFetch<ExpenseCategoryDto>(`/expense-categories/${c.id}`, {
        method: 'PATCH',
        body: { archived: !c.archived },
      });
      onChange(categories.map((x) => (x.id === u.id ? u : x)));
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Couldn’t change it.');
    } finally {
      setPending(null);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Expense categories"
      description="The standard categories are always there. Add your own for anything else — archived ones stay on past expenses but aren’t offered for new ones."
    >
      <ul className="mb-5 flex flex-col divide-y divide-line">
        {categories.map((c) => (
          <li key={c.id} className="flex min-h-11 items-center justify-between gap-3 py-1.5">
            <span className={`text-[15px] ${c.archived ? 'text-muted line-through' : 'text-ink'}`}>
              {c.name}
            </span>
            {c.isSystem ? (
              <span className="text-sm text-muted">Standard</span>
            ) : (
              <Button
                size="sm"
                variant="ghost"
                loading={pending === c.id}
                onClick={() => toggle(c)}
              >
                {c.archived ? 'Restore' : 'Archive'}
              </Button>
            )}
          </li>
        ))}
      </ul>
      <form onSubmit={add} className="flex flex-wrap items-end gap-3" noValidate>
        <div className="min-w-0 flex-1">
          <TextField
            label="New category"
            value={name}
            onChange={(e) => setName(e.target.value)}
            error={error}
            maxLength={60}
          />
        </div>
        <Button type="submit" loading={pending === 'new'}>
          Add category
        </Button>
      </form>
    </Dialog>
  );
}
