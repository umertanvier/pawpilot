import {
  EVENT_TYPES,
  EVENT_TYPE_LABEL,
  calendarEventCreateSchema,
  parseRRule,
  todayIn,
  type CalendarEventDto,
  type EditScope,
  type PetDto,
} from '@pawpilot/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import {
  LeadChips,
  RecurrenceEditor,
  Segments,
  TimeField,
  type RecurrenceValue,
} from '@/components/health-ui';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { DateField } from '@/components/ui/date-field';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { useAuth } from '@/lib/auth';
import { healthApi } from '@/lib/health';
import { petsApi } from '@/lib/pets';
import { useForm } from '@/lib/use-form';

/** Add or edit a reminder/event. Editing a repeating one asks: only this one, this and after, or all. */
export default function EventForm() {
  const { me } = useAuth();
  const params = useLocalSearchParams<{ id?: string; occurrence?: string; date?: string }>();
  const today = todayIn(me?.households[0]?.timezone ?? me?.timezone ?? 'America/New_York');
  const [pets, setPets] = useState<PetDto[]>([]);
  const [event, setEvent] = useState<CalendarEventDto | null>(null);
  const [loaded, setLoaded] = useState(!params.id);
  const [scope, setScope] = useState<EditScope>('this');
  const role = me?.households[0]?.role;
  const canHousehold = role === 'owner' || role === 'family';
  const f = useForm({
    title: '',
    petId: '' as string,
    eventType: 'custom' as (typeof EVENT_TYPES)[number],
    date: params.date ?? today,
    allDay: false,
    time: '09:00',
    durationMinutes: null as number | null,
    recurrence: null as RecurrenceValue,
    leadMinutes: [0] as number[],
    description: '',
  });
  const { set } = f;

  useEffect(() => {
    void petsApi.list().then((p) => {
      const editable = p.filter((x) => x.permissions.editRecords);
      setPets(editable);
      if (!params.id && editable[0] && !canHousehold) set('petId', editable[0].id);
    });
    if (params.id)
      void healthApi.event(params.id).then((e) => {
        setEvent(e);
        const rule = parseRRule(e.rrule);
        set('title', e.title);
        set('petId', e.petId ?? '');
        set('eventType', e.eventType);
        set('date', params.date ?? e.date);
        set('allDay', e.time === null);
        set('time', e.time ?? '09:00');
        set('durationMinutes', e.durationMinutes);
        set(
          'recurrence',
          rule
            ? {
                freq: rule.freq,
                interval: rule.interval,
                byWeekday: rule.byWeekday,
                until: rule.until ?? null,
              }
            : null,
        );
        set('leadMinutes', e.leadMinutes);
        set('description', e.description ?? '');
        setLoaded(true);
      });
  }, [params.id, params.date, set, canHousehold]);

  if (!loaded) return null;
  const v = f.values;
  const repeating = Boolean(event?.rrule);

  async function save() {
    const saved = await f.submit(calendarEventCreateSchema, async (input) => {
      const body: Record<string, unknown> = {
        ...input,
        petId: input.petId || null,
        time: v.allDay ? null : input.time,
        durationMinutes: v.allDay ? null : input.durationMinutes,
      };
      if (!event) return healthApi.saveEvent(body);
      body.scope = repeating ? scope : 'all';
      if (repeating) body.occurrence = params.occurrence;
      if (repeating && scope === 'this') delete body.recurrence;
      return healthApi.saveEvent(body, event.id);
    });
    if (saved) router.back();
  }

  return (
    <Screen edges="none">
      <Text variant="h2">{event ? 'Edit' : 'Add a reminder or event'}</Text>
      {f.formError ? <Alert tone="danger" message={f.formError} /> : null}
      <TextField
        label="What"
        value={v.title}
        onChangeText={(t) => set('title', t)}
        placeholder="e.g. Brush teeth"
        error={f.errors.title}
      />
      <ChoiceChips
        label="For"
        value={v.petId}
        onChange={(x) => set('petId', x)}
        options={[
          ...(canHousehold ? [{ value: '', label: 'Whole household' }] : []),
          ...pets.map((p) => ({ value: p.id, label: p.name })),
        ]}
      />
      <ChoiceChips
        label="Kind"
        value={v.eventType}
        onChange={(x) => set('eventType', x)}
        options={EVENT_TYPES.map((t) => ({ value: t, label: EVENT_TYPE_LABEL[t] }))}
      />
      <DateField
        label="Date"
        value={v.date}
        onChange={(d) => d && set('date', d)}
        error={f.errors.date}
      />
      <Checkbox label="All day" checked={v.allDay} onChange={(x) => set('allDay', x)} />
      {!v.allDay ? (
        <TimeField
          label="Time"
          value={v.time}
          onChange={(t) => set('time', t)}
          error={f.errors.time}
        />
      ) : null}
      {!repeating || scope !== 'this' ? (
        <RecurrenceEditor
          value={v.recurrence}
          onChange={(r) => set('recurrence', r)}
          startDate={v.date}
        />
      ) : null}
      <LeadChips
        value={v.leadMinutes}
        onChange={(l) => set('leadMinutes', l)}
        choices={[0, 15, 60, 1440, 2 * 1440, 7 * 1440]}
      />
      <TextField
        label="Notes (optional)"
        value={v.description}
        onChangeText={(t) => set('description', t)}
        multiline
        style={{ minHeight: 80, paddingTop: 12 }}
      />
      {repeating ? (
        <View style={{ gap: 8 }}>
          <Text variant="bodySm" weight="semibold">
            This event repeats. Change…
          </Text>
          <Segments
            label="Change which"
            value={scope}
            onChange={setScope}
            options={
              [
                { value: 'this', label: 'Only this one' },
                { value: 'following', label: 'This and after' },
                { value: 'all', label: 'All' },
              ] as const
            }
          />
        </View>
      ) : null}
      <Button
        title={event ? 'Save changes' : 'Add to calendar'}
        loading={f.pending}
        onPress={save}
      />
      {f.errors.petId ? <Text tone="danger">{f.errors.petId}</Text> : null}
    </Screen>
  );
}
