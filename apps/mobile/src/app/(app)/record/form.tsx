import {
  HEALTH_RECORD_TYPE_LABEL,
  RECORD_TABLE_TYPES,
  healthRecordCreateSchema,
  todayIn,
  type RecordTableType,
} from '@pawpilot/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { DateField } from '@/components/ui/date-field';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { useAuth } from '@/lib/auth';
import { healthApi } from '@/lib/health';
import { useForm } from '@/lib/use-form';

export default function RecordForm() {
  const { me } = useAuth();
  const params = useLocalSearchParams<{ petId: string; id?: string }>();
  const today = todayIn(me?.households[0]?.timezone ?? me?.timezone ?? 'America/New_York');
  const [loaded, setLoaded] = useState(!params.id);
  const f = useForm({
    recordType: 'vet_visit' as RecordTableType,
    occurredOn: today as string | null,
    title: '',
    description: '',
    notes: '',
  });
  const { set } = f;
  useEffect(() => {
    if (!params.id) return;
    void healthApi.record(params.id).then((r) => {
      set('recordType', r.recordType as RecordTableType);
      set('occurredOn', r.occurredOn);
      set('title', r.title);
      set('description', r.description ?? '');
      set('notes', r.notes ?? '');
      setLoaded(true);
    });
  }, [params.id, set]);
  if (!loaded) return null;
  const v = f.values;

  async function save() {
    const ok = await f.submit(null, async () => {
      const input = healthRecordCreateSchema.parse({
        petId: params.petId,
        recordType: v.recordType,
        occurredOn: v.occurredOn ?? '',
        title: v.title,
        description: v.description || null,
        notes: v.notes || null,
      });
      if (params.id) {
        const { petId: _p, ...patch } = input;
        void _p;
        return healthApi.saveRecord(patch, params.id);
      }
      return healthApi.saveRecord(input);
    });
    if (ok) router.back();
  }

  return (
    <Screen edges="none">
      <Text variant="h2">{params.id ? 'Edit record' : 'Add a health record'}</Text>
      {f.formError ? <Alert tone="danger" message={f.formError} /> : null}
      <ChoiceChips
        label="Type"
        value={v.recordType}
        onChange={(t) => set('recordType', t)}
        options={RECORD_TABLE_TYPES.map((t) => ({ value: t, label: HEALTH_RECORD_TYPE_LABEL[t] }))}
      />
      <DateField
        label="Date"
        value={v.occurredOn}
        onChange={(d) => set('occurredOn', d)}
        max={today}
        error={f.errors.occurredOn}
      />
      <TextField
        label="Title"
        value={v.title}
        onChangeText={(t) => set('title', t)}
        placeholder="e.g. Ear infection follow-up"
        error={f.errors.title}
      />
      <TextField
        label="Details (optional)"
        value={v.description}
        onChangeText={(t) => set('description', t)}
        multiline
        style={{ minHeight: 90, paddingTop: 12 }}
      />
      <TextField
        label="Private notes (optional)"
        value={v.notes}
        onChangeText={(t) => set('notes', t)}
        multiline
        style={{ minHeight: 70, paddingTop: 12 }}
      />
      <Button
        title={params.id ? 'Save changes' : 'Add record'}
        loading={f.pending}
        onPress={save}
      />
    </Screen>
  );
}
