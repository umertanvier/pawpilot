import { BILL_COPY, formatMoney, type EstimateDto } from '@pawpilot/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { LinkCard, OptionChips } from '@/components/money-ui';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { api, errorMessage } from '@/lib/api';
import { moneyApi } from '@/lib/money';
import { useMoneyScreen } from '@/lib/money-hooks';

type Cmp = { id: string; title: string; petName: string; count: number; updatedAt: string };

/** Compare two to four estimates for the same pet. */
export default function CompareScreen() {
  const s = useMoneyScreen<{ estimates: EstimateDto[]; comparisons: Cmp[] }>(async () => {
    const [e, c] = await Promise.all([
      api<{ data: EstimateDto[] }>('/vet-estimates'),
      api<{ data: Cmp[] }>('/estimate-comparisons'),
    ]);
    return { estimates: e.data, comparisons: c.data };
  });
  const [petId, setPetId] = useState('');
  const [title, setTitle] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const pets = s.access?.managePets ?? [];
  const pet = petId || pets[0]?.id || '';
  const forPet = (s.data?.estimates ?? []).filter((e) => e.petId === pet);
  async function create() {
    setBusy(true);
    try {
      const c = await moneyApi.createComparison({
        petId: pet,
        title: title.trim() || 'Estimate comparison',
        estimateIds: chosen,
      });
      router.push({ pathname: '/comparison/[id]', params: { id: c.id } });
    } catch (e) {
      s.setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Screen edges="none">
      {s.error ? <Alert tone="danger" message={s.error} /> : null}
      <Alert tone="warning" message={BILL_COPY.lowestPrice} />
      {pets.length ? (
        <Card>
          <Text variant="h3">New comparison</Text>
          <OptionChips
            label="Pet"
            value={pet}
            onChange={(v) => {
              setPetId(v);
              setChosen([]);
            }}
            options={pets.map((p) => ({ value: p.id, label: p.name }))}
          />
          <TextField
            label="Name (optional)"
            value={title}
            onChangeText={setTitle}
            maxLength={120}
          />
          {forPet.length < 2 ? (
            <View style={{ gap: 6 }}>
              <Text tone="muted">Add at least two estimates for this pet first.</Text>
              <Button
                title="Add an estimate"
                variant="secondary"
                onPress={() => router.push('/estimate/new')}
              />
            </View>
          ) : (
            forPet.map((e) => (
              <Checkbox
                key={e.id}
                label={`${e.label} · ${e.totalCents != null ? formatMoney(e.totalCents) : e.totalHighCents != null ? `${formatMoney(e.totalLowCents)}–${formatMoney(e.totalHighCents)}` : 'no total'}`}
                checked={chosen.includes(e.id)}
                onChange={(on) =>
                  setChosen(
                    on
                      ? chosen.length < 4
                        ? [...chosen, e.id]
                        : chosen
                      : chosen.filter((x) => x !== e.id),
                  )
                }
              />
            ))
          )}
          <Button
            title="Compare side by side"
            disabled={chosen.length < 2}
            loading={busy}
            onPress={create}
          />
        </Card>
      ) : null}
      {(s.data?.comparisons ?? []).map((c) => (
        <LinkCard
          key={c.id}
          title={c.title}
          sub={`${c.petName} · ${c.count} estimates`}
          onPress={() => router.push({ pathname: '/comparison/[id]', params: { id: c.id } })}
        />
      ))}
    </Screen>
  );
}
