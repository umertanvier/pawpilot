import { ACTIVITY_FILTERS, type ActivityEntryDto } from '@pawpilot/shared';
import { Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { when } from '@/components/household-ui';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { Text } from '@/components/ui/text';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { householdApi } from '@/lib/household';
import { useColors } from '@/theme';

export default function ActivityScreen() {
  const c = useColors();
  const { me } = useAuth();
  const h = me!.households[0]!;
  const [items, setItems] = useState<ActivityEntryDto[] | null>(null);
  const [nextBefore, setNextBefore] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await householdApi.activity(h.id, { action: filter || undefined });
      setItems(r.items);
      setNextBefore(r.nextBefore);
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [h.id, filter]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  return (
    <ScrollView
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 14 }}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await load();
            setRefreshing(false);
          }}
        />
      }
    >
      <Stack.Screen options={{ title: 'Activity' }} />
      {error ? <Alert tone="danger" message={error} /> : null}
      <ChoiceChips
        label="Show"
        options={ACTIVITY_FILTERS.map((f) => ({ value: f.value, label: f.label }))}
        value={filter}
        onChange={setFilter}
      />
      {items === null ? <Text tone="muted">Loading…</Text> : null}
      {items && items.length === 0 ? <Text tone="muted">Nothing here yet.</Text> : null}
      {items?.map((i) => (
        <View
          key={i.id}
          style={{ gap: 2, borderBottomWidth: 1, borderBottomColor: c.border, paddingBottom: 10 }}
        >
          <Text variant="bodySm" tone="muted">
            {when(i.at, h.timezone)}
          </Text>
          <Text>
            <Text weight="semibold">{i.actor}</Text> {i.text}
          </Text>
        </View>
      ))}
      {nextBefore ? (
        <Button
          title="Show older"
          variant="secondary"
          loading={busy}
          onPress={async () => {
            setBusy(true);
            try {
              const r = await householdApi.activity(h.id, {
                action: filter || undefined,
                before: nextBefore,
              });
              setItems((x) => [...(x ?? []), ...r.items]);
              setNextBefore(r.nextBefore);
            } catch (e) {
              setError(errorMessage(e));
            } finally {
              setBusy(false);
            }
          }}
        />
      ) : null}
    </ScrollView>
  );
}
