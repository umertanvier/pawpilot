import { formatMoney, type ComparisonCell, type ComparisonDto } from '@pawpilot/shared';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert as RNAlert, View } from 'react-native';
import { Pill, Row } from '@/components/money-ui';
import { VetQuestions } from '@/components/vet-questions';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { errorMessage } from '@/lib/api';
import { moneyApi } from '@/lib/money';

const cell = (c: ComparisonCell) =>
  c.amountCents != null
    ? formatMoney(c.amountCents)
    : c.lowCents != null || c.highCents != null
      ? `${formatMoney(c.lowCents)}–${formatMoney(c.highCents)}`
      : 'Not listed';

/** A comparison, one kind of charge at a time (phone-friendly instead of a wide table). */
export default function ComparisonScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [c, setC] = useState<ComparisonDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    moneyApi
      .comparison(id)
      .then(setC)
      .catch((e) => setError(errorMessage(e)));
  }, [id]);
  if (!c)
    return (
      <Screen edges="none">
        <Text tone="muted">{error ?? 'Loading…'}</Text>
      </Screen>
    );
  const r = c.result;
  return (
    <Screen edges="none">
      <Stack.Screen options={{ title: c.title }} />
      <Alert tone="warning" message={r.notice} />
      {r.rows.map((row) => (
        <Card key={row.category}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <Text variant="h3" style={{ flex: 1 }}>
              {row.label}
            </Text>
            {row.differsInScope ? <Pill label="Only on some" tone="warning" /> : null}
          </View>
          {row.cells.map((x, i) => (
            <Row
              key={r.estimates[i]!.id}
              label={r.estimates[i]!.label}
              sub={x.lines.join(', ') || undefined}
              value={cell(x)}
            />
          ))}
        </Card>
      ))}
      <Card>
        <Text variant="h3">Totals</Text>
        {r.totals.map((t, i) => (
          <Row key={r.estimates[i]!.id} label={r.estimates[i]!.label} value={cell(t)} strong />
        ))}
      </Card>
      <Card>
        <Text variant="h3">Details to ask about</Text>
        {r.missingDetails.map((list, i) => (
          <View key={r.estimates[i]!.id} style={{ gap: 2 }}>
            <Text weight="semibold">{r.estimates[i]!.label}</Text>
            <Text variant="bodySm" tone="muted">
              {list.length ? list.join(' ') : 'None noticed.'}
            </Text>
            {r.exclusions[i] ? <Text variant="bodySm">Not included: {r.exclusions[i]}</Text> : null}
            {r.paymentTerms[i] ? (
              <Text variant="bodySm">Payment terms: {r.paymentTerms[i]}</Text>
            ) : null}
          </View>
        ))}
      </Card>
      <VetQuestions source={{ type: 'comparison', id: c.id }} />
      {c.canEdit ? (
        <Button
          title="Delete comparison"
          variant="ghost"
          onPress={() =>
            RNAlert.alert('Delete this comparison?', 'The estimates themselves are kept.', [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Delete',
                style: 'destructive',
                onPress: async () => {
                  try {
                    await moneyApi.deleteComparison(c.id);
                    router.back();
                  } catch (e) {
                    setError(errorMessage(e));
                  }
                },
              },
            ])
          }
        />
      ) : null}
    </Screen>
  );
}
