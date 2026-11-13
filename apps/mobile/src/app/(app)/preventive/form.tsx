import {
  CARE_TYPES,
  CARE_TYPE_LABEL,
  parseRRule,
  preventiveCreateSchema,
  todayIn,
  type CareType,
  type PreventiveDto,
} from '@pawpilot/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  LeadChips,
  RecurrenceEditor,
  TimeField,
  type RecurrenceValue,
} from '@/components/health-ui';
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

export default function PreventiveForm() {
  const { me } = useAuth();
  const params = useLocalSearchParams<{ petId: string; id?: string }>();
  const today = todayIn(me?.households[0]?.timezone ?? me?.timezone ?? 'America/New_York');
  const [item, setItem] = useState<PreventiveDto | null>(null);
  const [loaded, setLoaded] = useState(!params.id);
  const f = useForm({
    careType: 'heartworm' as CareType,
    title: CARE_TYPE_LABEL.heartworm,
    productName: '',
    nextDueOn: today,
    time: '09:00',
    recurrence: { freq: 'monthly', interval: 1 } as RecurrenceValue,
    leadMinutes: [0] as number[],
    notes: '',
  });
  const { set } = f;
  useEffect(() => {
    if (!params.id) return;
    void healthApi.preventiveOne(params.id).then((p) => {
      setItem(p);
      const r = parseRRule(p.rrule);
      set('careType', p.careType);
      set('title', p.title);
      set('productName', p.productName ?? '');
      set('nextDueOn', p.nextDueOn ?? today);
      set('time', p.time);
      set(
        'recurrence',
        r
          ? { freq: r.freq, interval: r.interval, byWeekday: r.byWeekday, until: r.until ?? null }
          : null,
      );
      set('leadMinutes', p.leadMinutes);
      set('notes', p.notes ?? '');
      setLoaded(true);
    });
  }, [params.id, set, today]);
  if (!loaded) return null;
  const v = f.values;

  async function save() {
    const ok = await f.submit(null, async () => {
      const input = preventiveCreateSchema.parse({
        petId: params.petId,
        careType: v.careType,
        title: v.title,
        productName: v.productName || null,
        recurrence: v.recurrence,
        nextDueOn: v.nextDueOn,
        time: v.time,
        leadMinutes: v.leadMinutes,
        notes: v.notes || null,
        active: item?.active ?? true,
      });
      if (item) {
        const { petId: _p, ...patch } = input;
        void _p;
        return healthApi.savePreventive(patch, item.id);
      }
      return healthApi.savePreventive(input);
    });
    if (ok) router.back();
  }

  return (
    <Screen edges="none">
      <Text variant="h2">{item ? 'Edit preventive care' : 'Add preventive care'}</Text>
      {f.formError ? <Alert tone="danger" message={f.formError} /> : null}
      <ChoiceChips
        label="Type"
        value={v.careType}
        onChange={(t) => {
          if (!v.title || Object.values(CARE_TYPE_LABEL).includes(v.title))
            set('title', t === 'custom' ? '' : CARE_TYPE_LABEL[t]);
          set('careType', t);
        }}
        options={CARE_TYPES.map((t) => ({ value: t, label: CARE_TYPE_LABEL[t] }))}
      />
      <TextField
        label="Name"
        value={v.title}
        onChangeText={(t) => set('title', t)}
        error={f.errors.title}
      />
      <TextField
        label="Product (optional)"
        value={v.productName}
        onChangeText={(t) => set('productName', t)}
        placeholder="e.g. the brand on the box"
      />
      <DateField
        label={item ? 'Next due on' : 'First due on'}
        value={v.nextDueOn}
        onChange={(d) => d && set('nextDueOn', d)}
        error={f.errors.nextDueOn}
      />
      <TimeField label="Time" value={v.time} onChange={(t) => set('time', t)} />
      <RecurrenceEditor
        value={v.recurrence}
        onChange={(r) => set('recurrence', r)}
        startDate={v.nextDueOn}
        noneLabel="One time"
      />
      <LeadChips
        value={v.leadMinutes}
        onChange={(l) => set('leadMinutes', l)}
        choices={[0, 60, 1440, 3 * 1440, 7 * 1440]}
      />
      <TextField
        label="Notes (optional)"
        value={v.notes}
        onChangeText={(t) => set('notes', t)}
        multiline
        style={{ minHeight: 70, paddingTop: 12 }}
      />
      <Button title={item ? 'Save changes' : 'Add'} loading={f.pending} onPress={save} />
    </Screen>
  );
}
