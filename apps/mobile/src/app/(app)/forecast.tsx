import {
  FORECAST_FREQUENCIES,
  FORECAST_FREQUENCY_LABEL,
  FORECAST_NOTICE,
  FORECAST_SOURCE_LABEL,
  formatMoney,
  parseMoneyToCents,
  type ExpenseCategoryDto,
  type ForecastDto,
  type ForecastFrequency,
  type ForecastSuggestionDto,
} from '@pawpilot/shared';
import { useState } from 'react';
import { Alert as RNAlert, View } from 'react-native';
import { MoneyField, MonthBars, OptionChips, Pill, PlanGate, Row } from '@/components/money-ui';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { errorMessage } from '@/lib/api';
import { moneyApi, todayIso } from '@/lib/money';
import { useMoneyScreen } from '@/lib/money-hooks';

/** The cost forecast: pre-filled from real records, with your own amounts where PawPilot can't know. */
export default function ForecastScreen() {
  const s = useMoneyScreen<{
    forecasts: ForecastDto[];
    cats: ExpenseCategoryDto[];
    sugg: ForecastSuggestionDto[];
  } | null>(async () => {
    try {
      const [forecasts, cats] = await Promise.all([moneyApi.forecasts(), moneyApi.categories()]);
      const sugg = forecasts[0]?.canEdit ? await moneyApi.suggestions(forecasts[0].id) : [];
      return { forecasts, cats, sugg };
    } catch {
      return null;
    }
  });
  const [adding, setAdding] = useState<ForecastSuggestionDto | 'blank' | null>(null);
  const [busy, setBusy] = useState(false);
  const a = s.access;
  if (!a)
    return (
      <Screen edges="none">
        <Text tone="muted">{s.error ?? 'Loading…'}</Text>
      </Screen>
    );
  if (!a.features.expenses)
    return (
      <Screen edges="none">
        <PlanGate
          title="The cost forecast is part of the Plus and Family plans"
          body="See what the coming months are likely to cost, built from your insurance, repeating expenses and the costs you expect."
        />
      </Screen>
    );
  const f = s.data?.forecasts[0] ?? null;
  async function create() {
    setBusy(true);
    try {
      await moneyApi.createForecast({
        name: 'Household forecast',
        horizonMonths: 12,
        prefill: true,
      });
      await s.reload();
    } catch (e) {
      s.setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Screen edges="none">
      {s.error ? <Alert tone="danger" message={s.error} /> : null}
      {!f ? (
        <Card>
          <Text variant="h3">Plan ahead with a cost forecast</Text>
          <Text tone="muted">
            PawPilot starts it from your insurance premiums, repeating expenses and costs you’ve
            marked as estimated. You fill in anything it can’t price.
          </Text>
          {a.canManageAny ? (
            <Button title="Create forecast" loading={busy} onPress={create} />
          ) : (
            <Text tone="muted">Someone who manages expenses can create one.</Text>
          )}
        </Card>
      ) : (
        <>
          <Card>
            <Text variant="h3">{f.name}</Text>
            <Text variant="bodySm" weight="semibold">
              {FORECAST_NOTICE}
            </Text>
            <Row
              label="Per month (average)"
              value={formatMoney(f.estimatedMonthlyAverageCents)}
              strong
            />
            <Row label="Per year" value={formatMoney(f.estimatedYearlyCents)} />
            <Row
              label={`Over ${f.horizonMonths} months`}
              value={formatMoney(f.estimatedTotalCents)}
            />
            {f.items.length ? (
              <MonthBars
                months={f.months.map((m) => m.month)}
                estimated={f.months.map((m) => m.estimatedCents)}
                paid={f.months.map((m) => m.actualCents)}
              />
            ) : null}
            {f.canEdit ? (
              <OptionChips
                label="Looking ahead"
                value={String(f.horizonMonths)}
                onChange={async (v) => {
                  try {
                    await moneyApi.updateForecast(f.id, { horizonMonths: Number(v) });
                    await s.reload();
                  } catch (e) {
                    s.setError(errorMessage(e));
                  }
                }}
                options={['6', '12', '24', '36'].map((m) => ({ value: m, label: `${m} months` }))}
              />
            ) : null}
          </Card>
          {s.data && s.data.sugg.length > 0 ? (
            <Card>
              <Text variant="h3">Suggestions from your records</Text>
              <Text variant="bodySm" tone="muted">
                PawPilot doesn’t know prices for these. Add the ones you expect, with your own
                amount.
              </Text>
              {s.data.sugg.map((x) => (
                <View key={x.key} style={{ gap: 4 }}>
                  <Text weight="semibold">
                    {x.label}
                    {x.petName ? ` · ${x.petName}` : ''}
                  </Text>
                  <Text variant="bodySm" tone="muted">
                    {x.why}
                  </Text>
                  <Button
                    title="Add with an amount"
                    variant="secondary"
                    onPress={() => setAdding(x)}
                  />
                </View>
              ))}
            </Card>
          ) : null}
          {adding ? (
            <ItemForm
              forecast={f}
              cats={s.data?.cats ?? []}
              pets={a.walletPets}
              suggestion={adding === 'blank' ? undefined : adding}
              onCancel={() => setAdding(null)}
              onSaved={async () => {
                setAdding(null);
                await s.reload();
              }}
            />
          ) : f.canEdit ? (
            <Button title="Add a cost" onPress={() => setAdding('blank')} />
          ) : null}
          <Card>
            <Text variant="h3">What’s in this forecast</Text>
            {f.items.length === 0 ? <Text tone="muted">Nothing yet.</Text> : null}
            {f.items.map((i) => (
              <View key={i.id} style={{ gap: 2, paddingVertical: 4 }}>
                <Row
                  label={i.label}
                  value={formatMoney(i.amountCents)}
                  sub={`${i.categoryName} · ${i.petName ?? 'Shared'} · ${FORECAST_FREQUENCY_LABEL[i.frequency]}`}
                />
                <Pill label={FORECAST_SOURCE_LABEL[i.source]} />
                {f.canEdit ? (
                  <Button
                    title={`Remove ${i.label}`}
                    variant="ghost"
                    onPress={() =>
                      RNAlert.alert(
                        'Remove this cost?',
                        'It will no longer count toward the forecast.',
                        [
                          { text: 'Cancel', style: 'cancel' },
                          {
                            text: 'Remove',
                            style: 'destructive',
                            onPress: async () => {
                              try {
                                await moneyApi.deleteForecastItem(i.id);
                                await s.reload();
                              } catch (e) {
                                s.setError(errorMessage(e));
                              }
                            },
                          },
                        ],
                      )
                    }
                  />
                ) : null}
              </View>
            ))}
          </Card>
        </>
      )}
    </Screen>
  );
}

function ItemForm({
  forecast,
  cats,
  pets,
  suggestion,
  onCancel,
  onSaved,
}: {
  forecast: ForecastDto;
  cats: ExpenseCategoryDto[];
  pets: { id: string; name: string }[];
  suggestion?: ForecastSuggestionDto;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const [label, setLabel] = useState(suggestion?.label ?? '');
  const [amount, setAmount] = useState('');
  const [frequency, setFrequency] = useState<ForecastFrequency>(suggestion?.frequency ?? 'monthly');
  const [petId, setPetId] = useState(suggestion?.petId ?? forecast.petId ?? '');
  const [categoryId, setCategoryId] = useState(
    cats.find((c) => c.slug === (suggestion?.categorySlug ?? 'food'))?.id ?? cats[0]?.id ?? '',
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function save() {
    const cents = parseMoneyToCents(amount);
    if (!label.trim()) return setError('Say what the cost is for.');
    if (cents === null) return setError('Enter an amount like 45.');
    setBusy(true);
    try {
      await moneyApi.addForecastItem(forecast.id, {
        label: label.trim(),
        amountCents: cents,
        frequency,
        startsOn: suggestion?.startsOn ?? todayIso(),
        petId: petId || null,
        categoryId,
        source: suggestion?.source ?? 'owner',
        sourceId: suggestion?.sourceId ?? null,
      });
      onSaved();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card>
      <Text variant="h3">Add a cost</Text>
      {error ? <Alert tone="danger" message={error} /> : null}
      <TextField label="What it’s for" value={label} onChangeText={setLabel} maxLength={120} />
      <MoneyField label="Amount each time" value={amount} onChange={setAmount} />
      <OptionChips
        label="How often"
        value={frequency}
        onChange={setFrequency}
        options={FORECAST_FREQUENCIES.map((x) => ({
          value: x,
          label: FORECAST_FREQUENCY_LABEL[x],
        }))}
      />
      <OptionChips
        label="Pet"
        value={petId}
        onChange={setPetId}
        options={[
          { value: '', label: 'Shared' },
          ...pets.map((p) => ({ value: p.id, label: p.name })),
        ]}
      />
      <OptionChips
        label="Category"
        value={categoryId}
        onChange={setCategoryId}
        options={cats.filter((c) => !c.archived).map((c) => ({ value: c.id, label: c.name }))}
      />
      <Button title="Add to forecast" loading={busy} onPress={save} />
      <Button title="Cancel" variant="ghost" onPress={onCancel} />
    </Card>
  );
}
