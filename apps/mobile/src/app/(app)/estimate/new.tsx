import {
  DOC_KINDS,
  DOC_KIND_LABEL,
  ITEM_CATEGORIES,
  ITEM_CATEGORY_LABEL,
  centsToInput,
  classifyCharge,
  formatDateUS,
  parseMoneyToCents,
  type BillDocKind,
  type ItemCategory,
} from '@pawpilot/shared';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { MoneyField, OptionChips } from '@/components/money-ui';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { DateField } from '@/components/ui/date-field';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { ApiError, errorMessage } from '@/lib/api';
import { moneyApi, type BillDocCandidate } from '@/lib/money';
import { useMoneyScreen } from '@/lib/money-hooks';

type Line = {
  key: string;
  id?: string;
  description: string;
  amount: string;
  low: string;
  high: string;
  ranged: boolean;
  category: ItemCategory;
  touched: boolean;
};
const blank = (): Line => ({
  key: Math.random().toString(36).slice(2),
  description: '',
  amount: '',
  low: '',
  high: '',
  ranged: false,
  category: 'other',
  touched: false,
});

/** Open a confirmed estimate or bill, type one in line by line, or (with ?id=) edit one. */
export default function NewEstimate() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const s = useMoneyScreen<BillDocCandidate[]>(
    () => (id ? Promise.resolve([]) : moneyApi.billDocuments().catch(() => [])),
    [id],
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [petId, setPetId] = useState('');
  const [docKind, setDocKind] = useState<BillDocKind>('estimate');
  const [clinic, setClinic] = useState('');
  const [date, setDate] = useState<string | null>(null);
  const [total, setTotal] = useState('');
  const [lines, setLines] = useState<Line[]>([blank()]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [rangeTotal, setRangeTotal] = useState({ low: '', high: '' });
  const pets = s.access?.managePets ?? [];
  const pet = petId || pets[0]?.id || '';
  useEffect(() => {
    if (!id) return;
    moneyApi
      .estimate(id)
      .then((e) => {
        setPetId(e.petId);
        setDocKind(e.docKind);
        setClinic(e.clinicName ?? '');
        setDate(e.documentDate);
        setTotal(centsToInput(e.totalCents));
        setRangeTotal({ low: centsToInput(e.totalLowCents), high: centsToInput(e.totalHighCents) });
        if (e.items.length)
          setLines(
            e.items.map((i) => ({
              key: i.id,
              id: i.id,
              description: i.description,
              amount: centsToInput(i.amountCents),
              low: centsToInput(i.amountLowCents),
              high: centsToInput(i.amountHighCents),
              ranged: i.amountLowCents != null || i.amountHighCents != null,
              category: i.category,
              touched: true,
            })),
          );
      })
      .catch((e) => s.setError(errorMessage(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function fromDoc(d: BillDocCandidate) {
    setBusy(d.documentId);
    try {
      const e = await moneyApi.createEstimate({
        petId: d.petId,
        docKind: d.docKind,
        fromReadyDocumentId: d.documentId,
        items: [],
      });
      router.replace({ pathname: '/estimate/[id]', params: { id: e.id } });
    } catch (e) {
      s.setError(errorMessage(e));
      setBusy(null);
    }
  }
  async function save() {
    const errs: Record<string, string> = {};
    const items = lines
      .filter((l) => l.description.trim() || l.amount.trim() || l.low.trim() || l.high.trim())
      .map((l) => {
        if (!l.description.trim()) errs[l.key] = 'Describe the line as it’s written.';
        const m = (v: string) => {
          if (!v.trim()) return null;
          const c = parseMoneyToCents(v);
          if (c === null) errs[l.key] = 'Enter amounts like 120.50.';
          return c;
        };
        return {
          ...(l.id ? { id: l.id } : {}),
          description: l.description.trim(),
          category: l.category,
          amountCents: l.ranged ? null : m(l.amount),
          amountLowCents: l.ranged ? m(l.low) : null,
          amountHighCents: l.ranged ? m(l.high) : null,
        };
      });
    const totalCents = total.trim() ? parseMoneyToCents(total) : null;
    if (total.trim() && totalCents === null) errs.total = 'Enter an amount like 520.';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy('save');
    try {
      const low = rangeTotal.low.trim() ? parseMoneyToCents(rangeTotal.low) : null;
      const high = rangeTotal.high.trim() ? parseMoneyToCents(rangeTotal.high) : null;
      const body = {
        docKind,
        clinicName: clinic.trim() || null,
        documentDate: date,
        totalCents,
        totalLowCents: totalCents == null ? low : null,
        totalHighCents: totalCents == null ? high : null,
        items,
      };
      if (id) {
        await moneyApi.updateEstimate(id, body);
        router.back();
      } else {
        const e = await moneyApi.createEstimate({ petId: pet, ...body });
        router.replace({ pathname: '/estimate/[id]', params: { id: e.id } });
      }
    } catch (e) {
      if (e instanceof ApiError) setErrors(e.fields);
      s.setError(errorMessage(e));
      setBusy(null);
    }
  }

  if (s.access && !s.access.features.vetBillRescue)
    return (
      <Screen edges="none">
        <Alert
          tone="info"
          message="Understanding estimates and bills is part of the Plus and Family plans."
        />
      </Screen>
    );
  return (
    <Screen edges="none">
      <Stack.Screen options={{ title: id ? 'Edit lines' : 'Add an estimate or bill' }} />
      {s.error ? <Alert tone="danger" message={s.error} /> : null}
      {s.data && s.data.length > 0 ? (
        <Card>
          <Text variant="h3">From a document you confirmed</Text>
          {s.data.map((d) => (
            <View key={d.documentId} style={{ gap: 4, paddingVertical: 4 }}>
              <Text weight="semibold">{d.title}</Text>
              <Text variant="bodySm" tone="muted">
                {d.petName} · {d.docKind === 'estimate' ? 'Estimate' : 'Bill'}
                {d.documentDate ? ` · ${formatDateUS(d.documentDate)}` : ''} · {d.lineCount} lines
              </Text>
              <Button
                title={`Explain this ${d.docKind === 'estimate' ? 'estimate' : 'bill'}`}
                loading={busy === d.documentId}
                onPress={() => fromDoc(d)}
              />
            </View>
          ))}
        </Card>
      ) : null}
      <Card>
        <Text variant="h3">{id ? 'Lines and totals' : 'Type it in yourself'}</Text>
        <Text variant="bodySm" tone="muted">
          Copy each line as it’s written. PawPilot suggests the kind of charge; change it if it’s
          wrong.
        </Text>
        {!id ? (
          <OptionChips
            label="Pet"
            value={pet}
            onChange={setPetId}
            options={pets.map((p) => ({ value: p.id, label: p.name }))}
          />
        ) : null}
        <OptionChips
          label="What is it?"
          value={docKind}
          onChange={setDocKind}
          options={DOC_KINDS.map((k) => ({ value: k, label: DOC_KIND_LABEL[k] }))}
        />
        <TextField
          label="Clinic or hospital"
          value={clinic}
          onChangeText={setClinic}
          maxLength={160}
        />
        <DateField label="Date on the document" value={date} onChange={setDate} optional />
        {lines.map((l, i) => (
          <View key={l.key} style={{ gap: 8, paddingVertical: 6 }}>
            <TextField
              label={`Line ${i + 1}`}
              value={l.description}
              error={errors[l.key]}
              onChangeText={(v) =>
                setLines((ls) =>
                  ls.map((x) =>
                    x.key === l.key
                      ? {
                          ...x,
                          description: v,
                          ...(x.touched ? {} : { category: classifyCharge(v) }),
                        }
                      : x,
                  ),
                )
              }
              maxLength={300}
            />
            {l.ranged ? (
              <>
                <MoneyField
                  label="From"
                  value={l.low}
                  onChange={(v) =>
                    setLines((ls) => ls.map((x) => (x.key === l.key ? { ...x, low: v } : x)))
                  }
                />
                <MoneyField
                  label="To"
                  value={l.high}
                  onChange={(v) =>
                    setLines((ls) => ls.map((x) => (x.key === l.key ? { ...x, high: v } : x)))
                  }
                />
              </>
            ) : (
              <MoneyField
                label="Amount"
                value={l.amount}
                onChange={(v) =>
                  setLines((ls) => ls.map((x) => (x.key === l.key ? { ...x, amount: v } : x)))
                }
              />
            )}
            <Checkbox
              label="Shown as a range"
              checked={l.ranged}
              onChange={(v) =>
                setLines((ls) => ls.map((x) => (x.key === l.key ? { ...x, ranged: v } : x)))
              }
            />
            <OptionChips
              label="Kind of charge"
              value={l.category}
              onChange={(v) =>
                setLines((ls) =>
                  ls.map((x) => (x.key === l.key ? { ...x, category: v, touched: true } : x)),
                )
              }
              options={ITEM_CATEGORIES.map((c) => ({ value: c, label: ITEM_CATEGORY_LABEL[c] }))}
            />
            {lines.length > 1 ? (
              <Button
                title={`Remove line ${i + 1}`}
                variant="ghost"
                onPress={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
              />
            ) : null}
          </View>
        ))}
        <Button
          title="Add a line"
          variant="secondary"
          onPress={() => setLines((ls) => [...ls, blank()])}
        />
        <MoneyField
          label="Total as printed"
          value={total}
          onChange={setTotal}
          error={errors.total}
        />
        {!total.trim() ? (
          <>
            <MoneyField
              label="Or a total range: from"
              value={rangeTotal.low}
              onChange={(v) => setRangeTotal((r) => ({ ...r, low: v }))}
            />
            <MoneyField
              label="To"
              value={rangeTotal.high}
              onChange={(v) => setRangeTotal((r) => ({ ...r, high: v }))}
            />
          </>
        ) : null}
        <Button
          title={id ? 'Save changes' : 'Save and explain'}
          loading={busy === 'save'}
          disabled={!pet}
          onPress={save}
        />
      </Card>
    </Screen>
  );
}
