import type { HandoverReportDto } from '@pawpilot/shared';
import { router, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView } from 'react-native';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Text } from '@/components/ui/text';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { householdApi } from '@/lib/household';
import { useColors } from '@/theme';

export default function HandoverListScreen() {
  const c = useColors();
  const { me } = useAuth();
  const h = me!.households[0]!;
  const [reports, setReports] = useState<HandoverReportDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const load = useCallback(async () => {
    try {
      setReports(await householdApi.reports(h.id));
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [h.id]);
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
      <Stack.Screen options={{ title: 'Handover reports' }} />
      {error ? <Alert tone="danger" message={error} /> : null}
      <Text tone="muted">
        Everything a sitter or helper needs on one page — built from what’s already in PawPilot, so
        it’s current whenever you open or share it.
      </Text>
      {reports === null ? <Text tone="muted">Loading…</Text> : null}
      {reports && reports.length === 0 ? (
        <Card style={{ gap: 6 }}>
          <Text variant="h3">No handover reports yet</Text>
          <Text tone="muted">
            Pick the pets and sections, add your own notes, then share a private link that expires.
          </Text>
        </Card>
      ) : null}
      {reports?.map((r) => {
        const live = r.shareLinks.filter(
          (l) => !l.revokedAt && new Date(l.expiresAt).getTime() > Date.now(),
        );
        return (
          <Pressable
            key={r.id}
            accessibilityRole="button"
            accessibilityLabel={r.title}
            onPress={() => router.push({ pathname: '/handover/[id]', params: { id: r.id } })}
          >
            <Card style={{ gap: 4 }}>
              <Text weight="semibold">{r.title}</Text>
              <Text variant="bodySm" tone="muted">
                {r.petNames.join(', ')}
                {r.validFrom && r.validUntil ? ` · ${r.validFrom} – ${r.validUntil}` : ''}
              </Text>
              <Text variant="bodySm" tone="muted">
                {live.length === 0
                  ? 'Not shared'
                  : `${live.length} active link${live.length === 1 ? '' : 's'}`}
              </Text>
            </Card>
          </Pressable>
        );
      })}
      <Button title="New report" onPress={() => router.push('/handover/form')} />
    </ScrollView>
  );
}
