import { HEALTH_RECORD_TYPE_LABEL, formatDateUS, type HealthRecordDto } from '@pawpilot/shared';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert as RNAlert, View } from 'react-native';
import { ProvenanceBadge } from '@/components/health-ui';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { errorMessage } from '@/lib/api';
import { healthApi, type Revision } from '@/lib/health';

const FIELD: Record<string, string> = {
  record_type: 'Type',
  occurred_on: 'Date',
  title: 'Title',
  description: 'Details',
  notes: 'Notes',
  provider_contact_id: 'Vet or provider',
};

export default function RecordScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [rec, setRec] = useState<(HealthRecordDto & { canEdit: boolean }) | null>(null);
  const [revs, setRevs] = useState<Revision[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useFocusEffect(
    useCallback(() => {
      healthApi
        .record(id)
        .then(setRec)
        .catch((e) => setError(errorMessage(e)));
      setRevs(null);
    }, [id]),
  );
  if (!rec)
    return (
      <Screen edges="none">
        {error ? <Alert tone="danger" message={error} /> : <Text tone="muted">Loading…</Text>}
      </Screen>
    );
  return (
    <Screen edges="none">
      <View style={{ gap: 6 }}>
        <Text variant="caption" tone="primary" weight="bold">
          {HEALTH_RECORD_TYPE_LABEL[rec.recordType]} · {formatDateUS(rec.occurredOn)}
        </Text>
        <Text variant="h1">{rec.title}</Text>
        <ProvenanceBadge provenance={rec.provenance} />
      </View>
      {error ? <Alert tone="danger" message={error} /> : null}
      {rec.description ? <Text>{rec.description}</Text> : null}
      {rec.notes ? (
        <Card>
          <Text variant="bodySm" weight="semibold">
            Notes
          </Text>
          <Text>{rec.notes}</Text>
        </Card>
      ) : null}
      {rec.canEdit ? (
        <Button
          title="Edit"
          variant="secondary"
          onPress={() =>
            router.push({ pathname: '/record/form', params: { petId: rec.petId, id: rec.id } })
          }
        />
      ) : null}
      {rec.revisions > 0 && revs === null ? (
        <Button
          title={`Edit history (${rec.revisions})`}
          variant="ghost"
          onPress={() =>
            healthApi
              .revisions(id)
              .then(setRevs)
              .catch((e) => setError(errorMessage(e)))
          }
        />
      ) : null}
      {revs ? (
        <Card>
          <Text variant="h3">Edit history</Text>
          {revs.map((r) => (
            <View key={r.id} style={{ gap: 2 }}>
              <Text weight="semibold">
                {new Date(r.changedAt).toLocaleString('en-US', {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}
                {r.changedBy ? ` · ${r.changedBy}` : ''}
              </Text>
              {Object.entries(r.changes).map(([k, ch]) => (
                <Text key={k} variant="bodySm" tone="muted">
                  {FIELD[k] ?? k}: {String(ch.from ?? '—')} → {String(ch.to ?? '—')}
                </Text>
              ))}
            </View>
          ))}
        </Card>
      ) : null}
      {rec.canEdit ? (
        <Button
          title="Delete"
          variant="ghost"
          onPress={() =>
            RNAlert.alert(
              'Delete this record?',
              'It is removed from the timeline for everyone in your household.',
              [
                { text: 'Keep', style: 'cancel' },
                {
                  text: 'Delete',
                  style: 'destructive',
                  onPress: async () => {
                    try {
                      await healthApi.deleteRecord(rec.id);
                      router.back();
                    } catch (e) {
                      setError(errorMessage(e));
                    }
                  },
                },
              ],
            )
          }
        />
      ) : null}
    </Screen>
  );
}
