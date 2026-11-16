import {
  PLANS,
  TASK_TYPES,
  TASK_TYPE_LABEL,
  careTaskCreateSchema,
  parseRRule,
  todayIn,
  type CareTaskDto,
  type MemberDto,
  type PetDto,
  type TaskType,
} from '@pawpilot/shared';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import {
  LeadChips,
  RecurrenceEditor,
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
import { householdApi } from '@/lib/household';
import { petsApi } from '@/lib/pets';
import { useForm } from '@/lib/use-form';

/** Create or edit a care task. `sitterAccessId` makes it a sitter-only task. */
export default function TaskForm() {
  const { me } = useAuth();
  const h = me!.households[0]!;
  const params = useLocalSearchParams<{
    id?: string;
    sitterAccessId?: string;
    sitterMemberId?: string;
  }>();
  const [pets, setPets] = useState<PetDto[]>([]);
  const [members, setMembers] = useState<MemberDto[]>([]);
  const [task, setTask] = useState<CareTaskDto | null>(null);
  const [loaded, setLoaded] = useState(!params.id);
  const canHousehold = h.role === 'owner' || h.role === 'family';
  const coordination = PLANS[h.plan].features.caregiverCoordination;
  const f = useForm({
    title: '',
    petId: '' as string,
    taskType: 'feeding' as TaskType,
    instructions: '',
    notes: '',
    startDate: todayIn(h.timezone),
    allDay: false,
    time: '09:00',
    recurrence: { freq: 'daily', interval: 1, until: null } as RecurrenceValue,
    untilDate: null as string | null,
    leadMinutes: [0] as number[],
    requiresPhotoProof: false,
    remind: true,
    assigneeMemberIds: (params.sitterMemberId ? [params.sitterMemberId] : []) as string[],
  });
  const { set } = f;

  useEffect(() => {
    void Promise.all([petsApi.list(), householdApi.members(h.id)]).then(([p, m]) => {
      const editable = p.filter((x) => x.permissions.editRecords);
      setPets(editable);
      setMembers(m);
      if (!params.id && editable[0] && !canHousehold) set('petId', editable[0].id);
    });
    if (params.id)
      void householdApi.task(params.id).then((t) => {
        setTask(t);
        const rule = parseRRule(t.rrule);
        set('title', t.title);
        set('petId', t.petId ?? '');
        set('taskType', t.taskType);
        set('instructions', t.instructions ?? '');
        set('notes', t.notes ?? '');
        set('startDate', t.startDate);
        set('allDay', t.time === null);
        set('time', t.time ?? '09:00');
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
        set('untilDate', t.untilDate);
        set('leadMinutes', t.leadMinutes);
        set('requiresPhotoProof', t.requiresPhotoProof);
        set('remind', t.remind);
        set(
          'assigneeMemberIds',
          t.assignees.map((a) => a.memberId),
        );
        setLoaded(true);
      });
  }, [params.id, h.id, canHousehold, set]);

  if (!loaded) return null;
  const v = f.values;
  const sitterOnly = params.sitterAccessId ?? task?.sitterAccessId ?? null;
  const assignable = members.filter((m) =>
    sitterOnly
      ? m.id === (params.sitterMemberId ?? v.assigneeMemberIds[0]) || m.role !== 'sitter'
      : m.role !== 'sitter',
  );

  async function save() {
    const saved = await f.submit(
      task ? null : careTaskCreateSchema,
      async (input: Record<string, unknown>) => {
        const body = {
          ...input,
          petId: v.petId || null,
          time: v.allDay ? null : v.time,
          instructions: v.instructions.trim() || null,
          notes: v.notes.trim() || null,
          assigneeMemberIds: v.assigneeMemberIds,
        };
        return task
          ? householdApi.updateTask(task.id, body)
          : householdApi.createTask({
              ...body,
              householdId: h.id,
              sitterAccessId: sitterOnly ?? undefined,
            });
      },
    );
    if (saved) router.back();
  }

  return (
    <Screen edges="none">
      <Stack.Screen options={{ title: task ? 'Edit task' : 'New care task' }} />
      {f.formError ? (
        <Alert tone={f.formError.includes('plan') ? 'warning' : 'danger'} message={f.formError} />
      ) : null}
      {sitterOnly ? (
        <Alert
          tone="info"
          message="Only the sitter sees this task, and only while their access is open."
        />
      ) : null}
      <TextField
        label="What needs doing"
        value={v.title}
        onChangeText={(t) => set('title', t)}
        placeholder="e.g. Breakfast"
        error={f.errors.title}
      />
      <ChoiceChips
        label="Kind"
        options={TASK_TYPES.map((t) => ({ value: t, label: TASK_TYPE_LABEL[t] }))}
        value={v.taskType}
        onChange={(t) => set('taskType', t)}
      />
      <ChoiceChips
        label="For"
        options={[
          ...(canHousehold ? [{ value: '', label: 'Whole household' }] : []),
          ...pets.map((p) => ({ value: p.id, label: p.name })),
        ]}
        value={v.petId}
        onChange={(p) => set('petId', p)}
      />
      {f.errors.petId ? (
        <Text variant="bodySm" tone="danger">
          {f.errors.petId}
        </Text>
      ) : null}
      <TextField
        label="How to do it (optional)"
        value={v.instructions}
        onChangeText={(t) => set('instructions', t)}
        multiline
        numberOfLines={3}
        style={{ minHeight: 80 }}
        placeholder="e.g. One cup of kibble, fresh water."
        error={f.errors.instructions}
      />
      <DateField
        label="Starts"
        value={v.startDate}
        onChange={(d) => d && set('startDate', d)}
        error={f.errors.startDate}
      />
      <Checkbox
        label="No set time (any time that day)"
        checked={v.allDay}
        onChange={(b) => set('allDay', b)}
      />
      {!v.allDay ? (
        <TimeField
          label="Time"
          value={v.time}
          onChange={(t) => set('time', t)}
          error={f.errors.time}
        />
      ) : null}
      <RecurrenceEditor
        value={v.recurrence}
        onChange={(r) => set('recurrence', r)}
        startDate={v.startDate}
      />
      <DateField
        label="Ends (optional)"
        value={v.untilDate}
        onChange={(d) => set('untilDate', d)}
        optional
        error={f.errors.untilDate}
      />
      <View style={{ gap: 4 }}>
        <Text variant="bodySm" weight="semibold">
          Who does it
        </Text>
        {!coordination && !sitterOnly ? (
          <Text variant="bodySm" tone="muted">
            Assigning tasks to people is part of the Family plan.
          </Text>
        ) : null}
        {assignable.map((m) => (
          <Checkbox
            key={m.id}
            label={`${m.name}${m.isYou ? ' (you)' : ''}${m.role === 'sitter' ? ' — sitter' : ''}`}
            checked={v.assigneeMemberIds.includes(m.id)}
            onChange={(on) =>
              set(
                'assigneeMemberIds',
                on ? [...v.assigneeMemberIds, m.id] : v.assigneeMemberIds.filter((x) => x !== m.id),
              )
            }
          />
        ))}
        {f.errors.assigneeMemberIds ? (
          <Text variant="bodySm" tone="danger">
            {f.errors.assigneeMemberIds}
          </Text>
        ) : null}
      </View>
      <Checkbox
        label="Send a reminder to whoever is assigned"
        checked={v.remind}
        onChange={(b) => set('remind', b)}
      />
      <LeadChips
        value={v.leadMinutes}
        onChange={(l) => set('leadMinutes', l)}
        choices={[0, 15, 30, 60]}
        label="Remind"
      />
      <Checkbox
        label="Ask for a photo when it’s marked done"
        checked={v.requiresPhotoProof}
        onChange={(b) => set('requiresPhotoProof', b)}
      />
      <TextField
        label="Notes (optional)"
        value={v.notes}
        onChangeText={(t) => set('notes', t)}
        multiline
        style={{ minHeight: 60 }}
        error={f.errors.notes}
      />
      <Button title={task ? 'Save changes' : 'Add task'} loading={f.pending} onPress={save} />
    </Screen>
  );
}
