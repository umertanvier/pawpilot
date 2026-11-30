'use client';
import { LineChart, Pencil, Plus, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  FORECAST_FREQUENCIES,
  FORECAST_FREQUENCY_LABEL,
  FORECAST_NOTICE,
  FORECAST_SOURCE_LABEL,
  centsToInput,
  formatMoney,
  parseMoneyToCents,
  type ExpenseCategoryDto,
  type ForecastDto,
  type ForecastFrequency,
  type ForecastItemDto,
  type ForecastSuggestionDto,
} from '@pawpilot/shared';
import { apiFetch, ApiClientError } from '@/lib/api-client';
import { shortDate } from '@/lib/format';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { Card, CardHeader } from '../ui/card';
import { ConfirmDialog } from '../ui/confirm-dialog';
import { Dialog } from '../ui/dialog';
import { EmptyState } from '../ui/empty-state';
import { SelectField, TextField } from '../ui/field';
import { Fact, MonthColumns, MoneyField, SourceTag, todayLocal } from './bits';
import type { WalletPet } from './expense-form';

export function ForecastPanel({
  forecasts: initial,
  categories,
  pets,
  canEdit,
}: {
  forecasts: ForecastDto[];
  categories: ExpenseCategoryDto[];
  pets: WalletPet[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [forecasts, setForecasts] = useState(initial);
  const [currentId, setCurrentId] = useState(initial[0]?.id ?? null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = forecasts.find((f) => f.id === currentId) ?? null;
  const replace = (f: ForecastDto) =>
    setForecasts((all) => all.map((x) => (x.id === f.id ? f : x)));

  async function create(petId: string, horizon: number) {
    setCreating(true);
    setError(null);
    try {
      const f = await apiFetch<ForecastDto>('/forecasts', {
        body: {
          name: petId
            ? `${pets.find((p) => p.id === petId)?.name ?? 'Pet'}’s forecast`
            : 'Household forecast',
          petId: petId || null,
          horizonMonths: horizon,
          prefill: true,
        },
      });
      setForecasts((all) => [f, ...all]);
      setCurrentId(f.id);
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : 'Couldn’t create the forecast.');
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {error && <Alert tone="danger">{error}</Alert>}
      {!current ? (
        <NewForecast pets={pets} onCreate={create} pending={creating} canEdit={canEdit} first />
      ) : (
        <>
          {forecasts.length > 1 && (
            <div className="w-64">
              <SelectField
                label="Forecast"
                value={current.id}
                onChange={(e) => setCurrentId(e.target.value)}
              >
                {forecasts.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </SelectField>
            </div>
          )}
          <ForecastView
            key={current.id}
            forecast={current}
            categories={categories}
            pets={pets}
            onChange={replace}
            onDeleted={() => {
              const rest = forecasts.filter((f) => f.id !== current.id);
              setForecasts(rest);
              setCurrentId(rest[0]?.id ?? null);
              router.refresh();
            }}
          />
          {canEdit && (
            <NewForecast pets={pets} onCreate={create} pending={creating} canEdit={canEdit} />
          )}
        </>
      )}
    </div>
  );
}

function NewForecast({
  pets,
  onCreate,
  pending,
  canEdit,
  first,
}: {
  pets: WalletPet[];
  onCreate: (petId: string, horizon: number) => void;
  pending: boolean;
  canEdit: boolean;
  first?: boolean;
}) {
  const [petId, setPetId] = useState('');
  const [horizon, setHorizon] = useState(12);
  if (!canEdit)
    return first ? (
      <EmptyState icon={<LineChart className="size-5" aria-hidden />} title="No forecast yet">
        Someone who manages expenses can create one.
      </EmptyState>
    ) : null;
  return (
    <Card>
      <CardHeader
        title={first ? 'Plan ahead with a cost forecast' : 'Another forecast'}
        description="PawPilot starts it from what it already knows — insurance premiums, repeating expenses and costs you’ve marked as estimated. You fill in anything it can’t price, like medications and routine care."
      />
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-56">
          <SelectField label="For" value={petId} onChange={(e) => setPetId(e.target.value)}>
            <option value="">All pets</option>
            {pets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </SelectField>
        </div>
        <div className="w-44">
          <SelectField
            label="Looking ahead"
            value={String(horizon)}
            onChange={(e) => setHorizon(Number(e.target.value))}
          >
            {[6, 12, 24, 36].map((m) => (
              <option key={m} value={m}>
                {m} months
              </option>
            ))}
          </SelectField>
        </div>
        <Button loading={pending} onClick={() => onCreate(petId, horizon)}>
          Create forecast
        </Button>
      </div>
    </Card>
  );
}

function ForecastView({
  forecast: f,
  categories,
  pets,
  onChange,
  onDeleted,
}: {
  forecast: ForecastDto;
  categories: ExpenseCategoryDto[];
  pets: WalletPet[];
  onChange: (f: ForecastDto) => void;
  onDeleted: () => void;
}) {
  const [suggestions, setSuggestions] = useState<ForecastSuggestionDto[] | null>(null);
  const [itemDialog, setItemDialog] = useState<{
    item?: ForecastItemDto;
    suggestion?: ForecastSuggestionDto;
  } | null>(null);
  const [deleting, setDeleting] = useState<'forecast' | ForecastItemDto | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rename, setRename] = useState(false);
  const [name, setName] = useState(f.name);

  useEffect(() => {
    if (!f.canEdit) return;
    apiFetch<{ data: ForecastSuggestionDto[] }>(`/forecasts/${f.id}/suggestions`)
      .then((r) => setSuggestions(r.data))
      .catch(() => setSuggestions([]));
  }, [f.id, f.canEdit, f.items.length]);

  async function patch(body: object) {
    setError(null);
    try {
      onChange(await apiFetch<ForecastDto>(`/forecasts/${f.id}`, { method: 'PATCH', body }));
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : 'Couldn’t save that.');
    }
  }
  async function confirmDelete() {
    setPending(true);
    try {
      if (deleting === 'forecast') {
        await apiFetch(`/forecasts/${f.id}`, { method: 'DELETE' });
        setDeleting(null);
        onDeleted();
      } else if (deleting) {
        onChange(
          await apiFetch<ForecastDto>(`/forecast-items/${deleting.id}`, { method: 'DELETE' }),
        );
        setDeleting(null);
      }
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : 'Couldn’t delete it.');
    } finally {
      setPending(false);
    }
  }

  const year = new Date().getFullYear();
  return (
    <>
      {error && <Alert tone="danger">{error}</Alert>}
      <Card>
        <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
          <div>
            {rename ? (
              <form
                className="flex flex-wrap items-end gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void patch({ name });
                  setRename(false);
                }}
              >
                <TextField
                  label="Name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={80}
                />
                <Button size="sm" type="submit">
                  Save
                </Button>
              </form>
            ) : (
              <h2 className="text-lg font-bold tracking-tight text-ink">
                {f.name}
                {f.canEdit && (
                  <button
                    type="button"
                    onClick={() => setRename(true)}
                    className="ml-2 inline-grid size-8 place-items-center rounded-md align-middle text-muted hover:bg-surface-muted"
                  >
                    <Pencil className="size-4" aria-hidden />
                    <span className="sr-only">Rename</span>
                  </button>
                )}
              </h2>
            )}
            <p className="mt-1 text-sm font-semibold text-warning">{FORECAST_NOTICE}</p>
          </div>
          {f.canEdit && (
            <div className="flex flex-wrap items-end gap-2">
              <div className="w-40">
                <SelectField
                  label="Looking ahead"
                  value={String(f.horizonMonths)}
                  onChange={(e) => patch({ horizonMonths: Number(e.target.value) })}
                >
                  {[6, 12, 24, 36].map((m) => (
                    <option key={m} value={m}>
                      {m} months
                    </option>
                  ))}
                </SelectField>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setDeleting('forecast')}
                icon={<Trash2 className="size-4" aria-hidden />}
              >
                Delete forecast
              </Button>
            </div>
          )}
        </div>
        <dl className="mb-6 grid gap-4 sm:grid-cols-3">
          <Fact label="Estimated per month (average)">
            <span className="tabular text-2xl font-extrabold">
              {formatMoney(f.estimatedMonthlyAverageCents)}
            </span>
          </Fact>
          <Fact label="Estimated per year">
            <span className="tabular text-2xl font-extrabold">
              {formatMoney(f.estimatedYearlyCents)}
            </span>
          </Fact>
          <Fact label={`Estimated over ${f.horizonMonths} months`}>
            <span className="tabular text-2xl font-extrabold">
              {formatMoney(f.estimatedTotalCents)}
            </span>
          </Fact>
        </dl>
        {f.items.length > 0 && (
          <MonthColumns
            title="Estimated each month, with what you actually paid so far"
            months={f.months.map((m) => m.month)}
            series={[
              {
                key: 'estimated',
                label: 'Estimated',
                values: f.months.map((m) => m.estimatedCents),
              },
              { key: 'paid', label: 'Paid', values: f.months.map((m) => m.actualCents) },
            ]}
          />
        )}
      </Card>

      {suggestions && suggestions.length > 0 && (
        <Card>
          <CardHeader
            title="Suggestions from your records"
            description="PawPilot doesn’t know prices for these. Add the ones you expect, with your own amount."
          />
          <ul className="flex flex-col divide-y divide-line">
            {suggestions.map((s) => (
              <li key={s.key} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1 basis-60">
                  <p className="text-[15px] font-semibold text-ink">
                    {s.label}
                    {s.petName ? ` · ${s.petName}` : ''}
                  </p>
                  <p className="text-sm text-muted">{s.why}</p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setItemDialog({ suggestion: s })}
                >
                  Add with an amount
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <CardHeader
          title="What’s in this forecast"
          action={
            f.canEdit && (
              <Button
                size="sm"
                onClick={() => setItemDialog({})}
                icon={<Plus className="size-4" aria-hidden />}
              >
                Add a cost
              </Button>
            )
          }
        />
        {f.items.length === 0 ? (
          <EmptyState title="Nothing in the forecast yet">
            Add the costs you expect — food, insurance, medication, a planned procedure.
          </EmptyState>
        ) : (
          <ul className="flex flex-col divide-y divide-line">
            {f.items.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                <div className="min-w-0 flex-1 basis-60">
                  <p className="text-[15px] font-semibold text-ink">{i.label}</p>
                  <p className="text-sm text-muted">
                    {i.categoryName} · {i.petName ?? 'Shared'} ·{' '}
                    {FORECAST_FREQUENCY_LABEL[i.frequency]}
                    {i.frequency === 'once'
                      ? ` on ${shortDate(i.startsOn, year)}`
                      : ` from ${shortDate(i.startsOn, year)}`}
                    {i.endsOn ? ` until ${shortDate(i.endsOn, year)}` : ''}
                  </p>
                  <div className="mt-1">
                    <SourceTag>{FORECAST_SOURCE_LABEL[i.source]}</SourceTag>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <p className="tabular text-[15px] font-bold">{formatMoney(i.amountCents)}</p>
                  {i.frequency !== 'monthly' && i.frequency !== 'once' && (
                    <p className="tabular text-sm text-muted">
                      ≈ {formatMoney(i.monthlyAverageCents)} a month
                    </p>
                  )}
                </div>
                {f.canEdit && (
                  <div className="flex shrink-0 gap-1">
                    <button
                      type="button"
                      onClick={() => setItemDialog({ item: i })}
                      className="grid size-10 place-items-center rounded-md hover:bg-surface-muted"
                    >
                      <Pencil className="size-4" aria-hidden />
                      <span className="sr-only">Edit {i.label}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleting(i)}
                      className="grid size-10 place-items-center rounded-md text-danger hover:bg-danger-bg"
                    >
                      <Trash2 className="size-4" aria-hidden />
                      <span className="sr-only">Remove {i.label}</span>
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {f.byCategory.length > 0 && (
          <div className="mt-5 border-t border-line pt-4">
            <h3 className="mb-2 text-sm font-semibold text-muted">
              By category over {f.horizonMonths} months
            </h3>
            <dl className="grid gap-2 sm:grid-cols-2">
              {f.byCategory.map((c) => (
                <div key={c.categoryId} className="flex justify-between gap-3 text-[15px]">
                  <dt>{c.categoryName}</dt>
                  <dd className="tabular font-semibold">{formatMoney(c.estimatedCents)}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </Card>

      <Dialog
        open={itemDialog !== null}
        onClose={() => setItemDialog(null)}
        title={itemDialog?.item ? 'Edit cost' : 'Add a cost'}
      >
        {itemDialog && (
          <ItemForm
            forecast={f}
            categories={categories}
            pets={pets}
            item={itemDialog.item}
            suggestion={itemDialog.suggestion}
            onClose={() => setItemDialog(null)}
            onSaved={(nf) => {
              onChange(nf);
              setItemDialog(null);
            }}
          />
        )}
      </Dialog>
      <ConfirmDialog
        open={deleting !== null}
        title={deleting === 'forecast' ? 'Delete this forecast?' : 'Remove this cost?'}
        confirmLabel={deleting === 'forecast' ? 'Delete forecast' : 'Remove'}
        loading={pending}
        onConfirm={confirmDelete}
        onClose={() => setDeleting(null)}
      >
        {deleting === 'forecast'
          ? 'Your expenses aren’t affected — only this plan is removed.'
          : 'It will no longer count toward the forecast.'}
      </ConfirmDialog>
    </>
  );
}

function ItemForm({
  forecast,
  categories,
  pets,
  item,
  suggestion,
  onClose,
  onSaved,
}: {
  forecast: ForecastDto;
  categories: ExpenseCategoryDto[];
  pets: WalletPet[];
  item?: ForecastItemDto;
  suggestion?: ForecastSuggestionDto;
  onClose: () => void;
  onSaved: (f: ForecastDto) => void;
}) {
  const catFor = (slug?: string) => categories.find((c) => c.slug === slug)?.id;
  const active = categories.filter((c) => !c.archived || c.id === item?.categoryId);
  const [f, setF] = useState({
    label: item?.label ?? suggestion?.label ?? '',
    amount: centsToInput(item?.amountCents ?? suggestion?.amountCents),
    frequency: (item?.frequency ?? suggestion?.frequency ?? 'monthly') as ForecastFrequency,
    startsOn: item?.startsOn ?? suggestion?.startsOn ?? todayLocal(),
    endsOn: item?.endsOn ?? '',
    petId: item ? (item.petId ?? '') : (suggestion?.petId ?? forecast.petId ?? ''),
    categoryId: item?.categoryId ?? catFor(suggestion?.categorySlug) ?? active[0]?.id ?? '',
    notes: item?.notes ?? '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cents = parseMoneyToCents(f.amount);
    const errs: Record<string, string> = {};
    if (!f.label.trim()) errs.label = 'Say what the cost is for.';
    if (cents === null) errs.amount = 'Enter an amount like 45.';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    const body = {
      label: f.label,
      amountCents: cents,
      frequency: f.frequency,
      startsOn: f.startsOn,
      endsOn: f.endsOn || null,
      petId: f.petId || null,
      categoryId: f.categoryId,
      notes: f.notes || null,
      ...(item
        ? {}
        : { source: suggestion?.source ?? 'owner', sourceId: suggestion?.sourceId ?? null }),
    };
    setPending(true);
    setFormError(null);
    try {
      onSaved(
        item
          ? await apiFetch<ForecastDto>(`/forecast-items/${item.id}`, { method: 'PATCH', body })
          : await apiFetch<ForecastDto>(`/forecasts/${forecast.id}/items`, { body }),
      );
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrors(err.fields);
        if (!Object.keys(err.fields).length) setFormError(err.message);
      } else setFormError('Couldn’t save it.');
    } finally {
      setPending(false);
    }
  }
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      {formError && <Alert tone="danger">{formError}</Alert>}
      {suggestion && <p className="text-[15px] text-muted">{suggestion.why}</p>}
      <TextField
        label="What it’s for"
        value={f.label}
        onChange={(e) => set('label', e.target.value)}
        error={errors.label}
        maxLength={120}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <MoneyField
          label="Amount each time"
          value={f.amount}
          onChange={(v) => set('amount', v)}
          error={errors.amount ?? errors.amountCents}
        />
        <SelectField
          label="How often"
          value={f.frequency}
          onChange={(e) => set('frequency', e.target.value as ForecastFrequency)}
        >
          {FORECAST_FREQUENCIES.map((x) => (
            <option key={x} value={x}>
              {FORECAST_FREQUENCY_LABEL[x]}
            </option>
          ))}
        </SelectField>
        <TextField
          label={f.frequency === 'once' ? 'When' : 'Starting'}
          type="date"
          value={f.startsOn}
          onChange={(e) => set('startsOn', e.target.value)}
          error={errors.startsOn}
        />
        {f.frequency !== 'once' && (
          <TextField
            label="Until (optional)"
            type="date"
            value={f.endsOn}
            onChange={(e) => set('endsOn', e.target.value)}
            error={errors.endsOn}
          />
        )}
        <SelectField label="Pet" value={f.petId} onChange={(e) => set('petId', e.target.value)}>
          <option value="">Shared (not one pet)</option>
          {pets.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Category"
          value={f.categoryId}
          onChange={(e) => set('categoryId', e.target.value)}
          error={errors.categoryId}
        >
          {active.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </SelectField>
      </div>
      <TextField
        label="Notes (optional)"
        value={f.notes}
        onChange={(e) => set('notes', e.target.value)}
        maxLength={500}
      />
      <div className="flex justify-end gap-3">
        <Button type="button" variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" loading={pending}>
          {item ? 'Save changes' : 'Add to forecast'}
        </Button>
      </div>
    </form>
  );
}
