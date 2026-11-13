import { medicationCreateSchema, parseRRule, todayIn, type MedicationDto } from '@pawpilot/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import {
  LeadChips,
  RecurrenceEditor,
  TimesEditor,
  type RecurrenceValue,
} from '@/components/health-ui';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { DateField } from '@/components/ui/date-field';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { useAuth } from '@/lib/auth';
import { healthApi } from '@/lib/health';
import { useForm } from '@/lib/use-form';

/** Add or edit a medication. Dose and frequency are stored exactly as typed. */
export default function MedicationForm() {
  const { me } = useAuth();
  const params = useLocalSearchParams<{ petId: string; id?: string }>();
  const today = todayIn(me?.households[0]?.timezone ?? me?.timezone ?? 'America/New_York');
  const [med, setMed] = useState<MedicationDto | null>(null);
  const [loaded, setLoaded] = useState(!params.id);
  const f = useForm({
    name: '',
    dosageText: '',
    frequencyText: '',
    instructions: '',
    startDate: null as string | null,
    endDate: null as string | null,
    notes: '',
    refillQuantity: '',
    refillsRemaining: '',
    refillDueOn: null as string | null,
    withSchedule: true,
    times: ['08:00'] as string[],
    recurrence: { freq: 'daily', interval: 1 } as RecurrenceValue,
    startsOn: today,
    leadMinutes: [0] as number[],
    remind: true,
  });
  const { set } = f;

  useEffect(() => {
    if (!params.id) return;
    void healthApi.medication(params.id).then((m) => {
      setMed(m);
      set('name', m.name);
      set('dosageText', m.dosageText);
      set('frequencyText', m.frequencyText);
      set('instructions', m.instructions ?? '');
      set('startDate', m.startDate);
      set('endDate', m.endDate);
      set('notes', m.notes ?? '');
      set('refillQuantity', m.refillQuantity ?? '');
      set('refillsRemaining', m.refillsRemaining === null ? '' : String(m.refillsRemaining));
      set('refillDueOn', m.refillDueOn);
      set('withSchedule', Boolean(m.schedule));
      if (m.schedule) {
        const r = parseRRule(m.schedule.rrule);
        set('times', m.schedule.times);
        set(
          'recurrence',
          r
            ? { freq: r.freq, interval: r.interval, byWeekday: r.byWeekday }
            : { freq: 'daily', interval: 1 },
        );
        set('startsOn', m.schedule.startsOn);
        set('leadMinutes', m.schedule.leadMinutes);
        set('remind', m.schedule.remind);
      }
      setLoaded(true);
    });
  }, [params.id, set]);

  if (!loaded) return null;
  const v = f.values;

  async function save() {
    const input = {
      petId: params.petId,
      name: v.name,
      dosageText: v.dosageText,
      frequencyText: v.frequencyText,
      instructions: v.instructions || null,
      startDate: v.startDate,
      endDate: v.endDate,
      notes: v.notes || null,
      refillQuantity: v.refillQuantity || null,
      refillsRemaining: v.refillsRemaining === '' ? null : Number(v.refillsRemaining),
      refillDueOn: v.refillDueOn,
      schedule: v.withSchedule
        ? {
            times: v.times,
            recurrence: {
              freq: v.recurrence!.freq,
              interval: v.recurrence!.interval,
              byWeekday: v.recurrence!.byWeekday,
            },
            startsOn: v.startsOn,
            endsOn: v.recurrence?.until ?? v.endDate,
            leadMinutes: v.leadMinutes,
            remind: v.remind,
          }
        : null,
    };
    const saved = await f.submit(null, async () => {
      const parsed = medicationCreateSchema.parse(input);
      if (med) {
        const { petId: _p, ...patch } = parsed;
        void _p;
        return healthApi.saveMedication(patch, med.id);
      }
      return healthApi.saveMedication(parsed);
    });
    if (saved) router.replace({ pathname: '/medication/[id]', params: { id: saved.id } });
  }

  return (
    <Screen edges="none">
      <Text variant="h2">{med ? `Edit ${med.name}` : 'Add a medication'}</Text>
      {f.formError ? <Alert tone="danger" message={f.formError} /> : null}
      <TextField
        label="Name and strength"
        value={v.name}
        onChangeText={(t) => set('name', t)}
        placeholder="e.g. Apoquel 16 mg"
        error={f.errors.name}
      />
      <TextField
        label="Dose — exactly as written on the label"
        value={v.dosageText}
        onChangeText={(t) => set('dosageText', t)}
        placeholder="e.g. ½ tablet"
        hint="PawPilot never changes or calculates doses."
        error={f.errors.dosageText}
      />
      <TextField
        label="How often — exactly as written"
        value={v.frequencyText}
        onChangeText={(t) => set('frequencyText', t)}
        placeholder="e.g. Twice daily with food"
        error={f.errors.frequencyText}
      />
      <TextField
        label="Instructions (optional)"
        value={v.instructions}
        onChangeText={(t) => set('instructions', t)}
        multiline
        style={{ minHeight: 70, paddingTop: 12 }}
      />
      <DateField
        label="Started on (optional)"
        value={v.startDate}
        onChange={(d) => set('startDate', d)}
        optional
        error={f.errors.startDate}
      />
      <DateField
        label="Ends on (optional)"
        value={v.endDate}
        onChange={(d) => set('endDate', d)}
        optional
        error={f.errors.endDate}
      />

      <Card>
        <Text variant="h3">Dose schedule and reminders</Text>
        <Checkbox
          label="Put this medication on a schedule"
          checked={v.withSchedule}
          onChange={(x) => set('withSchedule', x)}
        />
        {v.withSchedule ? (
          <View style={{ gap: 14 }}>
            <TimesEditor
              value={v.times}
              onChange={(t) => set('times', t)}
              error={f.errors['schedule.times']}
            />
            <RecurrenceEditor
              value={v.recurrence}
              onChange={(r) => set('recurrence', r ?? { freq: 'daily', interval: 1 })}
              startDate={v.startsOn}
              allowNone={false}
            />
            <DateField
              label="First dose on"
              value={v.startsOn}
              onChange={(d) => d && set('startsOn', d)}
              error={f.errors['schedule.startsOn']}
            />
            <Checkbox
              label="Send reminders for each dose"
              checked={v.remind}
              onChange={(x) => set('remind', x)}
            />
            {v.remind ? (
              <LeadChips
                value={v.leadMinutes}
                onChange={(l) => set('leadMinutes', l)}
                choices={[0, 5, 15, 30, 60]}
              />
            ) : null}
          </View>
        ) : null}
      </Card>

      <Card>
        <Text variant="h3">Refills (optional)</Text>
        <TextField
          label="Quantity per fill"
          value={v.refillQuantity}
          onChangeText={(t) => set('refillQuantity', t)}
          placeholder="e.g. 30 tablets"
        />
        <TextField
          label="Refills left"
          value={v.refillsRemaining}
          onChangeText={(t) => set('refillsRemaining', t.replace(/\D/g, ''))}
          keyboardType="number-pad"
          error={f.errors.refillsRemaining}
        />
        <DateField
          label="Next refill needed by"
          value={v.refillDueOn}
          onChange={(d) => set('refillDueOn', d)}
          optional
        />
      </Card>
      <TextField
        label="Notes (optional)"
        value={v.notes}
        onChangeText={(t) => set('notes', t)}
        multiline
        style={{ minHeight: 70, paddingTop: 12 }}
      />
      <Button title={med ? 'Save changes' : 'Add medication'} loading={f.pending} onPress={save} />
    </Screen>
  );
}
