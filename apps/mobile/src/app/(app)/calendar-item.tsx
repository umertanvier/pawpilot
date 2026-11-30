import {
  APPOINTMENT_KIND_LABEL,
  CALENDAR_ITEM_LABEL,
  NOT_LOGGED_EXPLAINER,
  formatDateUS,
  formatTimeOfDay,
  type AppointmentDto,
  type CalendarEventDto,
  type CalendarItemDto,
  type EditScope,
} from '@pawpilot/shared';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert as RNAlert, View } from 'react-native';
import { Segments, StatusPill, kindColor } from '@/components/health-ui';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { errorMessage } from '@/lib/api';
import { appPathFor } from '@/lib/deep-links';
import { healthApi } from '@/lib/health';
import { useColors } from '@/theme';

const OPEN = new Set(['scheduled', 'notified', 'acknowledged', 'unanswered', 'overdue']);

/** One calendar item: what it is, and what you can do with it. */
export default function CalendarItemScreen() {
  const c = useColors();
  const params = useLocalSearchParams<{ item: string }>();
  const item = JSON.parse(params.item ?? '{}') as CalendarItemDto;
  const [appt, setAppt] = useState<AppointmentDto | null>(null);
  const [event, setEvent] = useState<CalendarEventDto | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [scope, setScope] = useState<EditScope>('this');
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    if (item.kind === 'appointment')
      healthApi
        .appointment(item.id)
        .then(setAppt)
        .catch((e) => setError(errorMessage(e)));
    // Insurance renewals and assistance follow-ups show as events but live elsewhere (item.link).
    if (item.kind === 'event' && !item.link)
      healthApi
        .event(item.id)
        .then(setEvent)
        .catch((e) => setError(errorMessage(e)));
  }, [item.kind, item.id, item.link]);

  async function run(key: string, fn: () => Promise<unknown>, close = true) {
    setBusy(key);
    setError(null);
    try {
      await fn();
      if (close) router.back();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }
  const act = (action: 'complete' | 'skip' | 'snooze' | 'reopen', snoozeMinutes?: number) =>
    run(action, () =>
      healthApi.act({
        reminderId: item.reminderId!,
        scheduledFor: item.start,
        action,
        snoozeMinutes,
      }),
    );

  const open = OPEN.has(item.status);
  const startsSoon = new Date(item.start).getTime() <= Date.now() + 2 * 3600_000;
  const past = new Date(item.start).getTime() <= Date.now();
  const canAct = Boolean(item.reminderId && item.canComplete && item.kind !== 'appointment');
  const when = `${formatDateUS(item.localDate)}${item.allDay || !item.localTime ? '' : ` at ${formatTimeOfDay(item.localTime)}`}`;

  return (
    <Screen edges="none">
      <View style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View
            style={{
              width: 10,
              height: 10,
              borderRadius: 5,
              backgroundColor: kindColor(c, item.kind).dot,
            }}
          />
          <Text variant="bodySm" weight="semibold" tone="muted">
            {item.kind === 'appointment' && appt
              ? APPOINTMENT_KIND_LABEL[appt.kind]
              : CALENDAR_ITEM_LABEL[item.kind]}
          </Text>
        </View>
        <Text variant="h1">{item.title}</Text>
        <Text>{when}</Text>
        {item.petName ? <Text tone="muted">For {item.petName}</Text> : null}
        <StatusPill status={item.status} />
        {item.subtitle ? <Text tone="muted">{item.subtitle}</Text> : null}
        {event?.rrule ? <Text tone="muted">Repeats · {event.recurrenceText}</Text> : null}
        {appt && (appt.reason || appt.notes) ? (
          <Text tone="muted">{[appt.reason, appt.notes].filter(Boolean).join('\n')}</Text>
        ) : null}
      </View>
      {item.status === 'unanswered' ? <Alert tone="info" message={NOT_LOGGED_EXPLAINER} /> : null}
      {error ? <Alert tone="danger" message={error} /> : null}

      {canAct ? (
        <Card>
          {open && startsSoon ? (
            <>
              <Button
                title={item.kind === 'medication' ? 'Given' : 'Done'}
                loading={busy === 'complete'}
                onPress={() => act('complete')}
              />
              <Button
                title="Skip this time"
                variant="secondary"
                loading={busy === 'skip'}
                onPress={() => act('skip')}
              />
              {past ? (
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <View style={{ flex: 1 }}>
                    <Button
                      title="In 15 min"
                      variant="ghost"
                      loading={busy === 'snooze'}
                      onPress={() => act('snooze', 15)}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Button title="In 1 hour" variant="ghost" onPress={() => act('snooze', 60)} />
                  </View>
                </View>
              ) : null}
            </>
          ) : open ? (
            <Text tone="muted">You can log this from two hours before it’s due.</Text>
          ) : (
            <Button
              title="Undo"
              variant="secondary"
              loading={busy === 'reopen'}
              onPress={() => act('reopen')}
            />
          )}
        </Card>
      ) : null}

      {appt?.canEdit ? (
        <Card>
          <Button
            title="Edit appointment"
            variant="secondary"
            onPress={() =>
              router.replace({ pathname: '/appointment/form', params: { id: appt.id } })
            }
          />
          {appt.status === 'scheduled' && new Date(appt.startsAt) <= new Date() ? (
            <Button
              title="Mark as attended"
              variant="secondary"
              loading={busy === 'attended'}
              onPress={() =>
                run('attended', () => healthApi.saveAppointment({ status: 'completed' }, appt.id))
              }
            />
          ) : null}
          {appt.status === 'scheduled' ? (
            <Button
              title="Cancel appointment"
              variant="ghost"
              loading={busy === 'cancel'}
              onPress={() =>
                run('cancel', () => healthApi.saveAppointment({ status: 'cancelled' }, appt.id))
              }
            />
          ) : (
            <Button
              title="Set back to scheduled"
              variant="ghost"
              loading={busy === 'resched'}
              onPress={() =>
                run('resched', () => healthApi.saveAppointment({ status: 'scheduled' }, appt.id))
              }
            />
          )}
          <Button
            title="Delete"
            variant="ghost"
            onPress={() =>
              RNAlert.alert('Delete this appointment?', 'Its reminders are removed too.', [
                { text: 'Keep', style: 'cancel' },
                {
                  text: 'Delete',
                  style: 'destructive',
                  onPress: () => void run('delete', () => healthApi.deleteAppointment(appt.id)),
                },
              ])
            }
          />
        </Card>
      ) : null}

      {event?.canEdit ? (
        <Card>
          <Button
            title="Edit"
            variant="secondary"
            onPress={() =>
              router.replace({
                pathname: '/event/form',
                params: { id: event.id, occurrence: item.start, date: item.localDate },
              })
            }
          />
          {cancelling && event.rrule ? (
            <>
              <Segments
                label="Which ones"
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
              <Button
                title="Cancel these"
                loading={busy === 'cancelEvent'}
                onPress={() =>
                  run('cancelEvent', () =>
                    healthApi.cancelEvent(event.id, { scope, occurrence: item.start }),
                  )
                }
              />
            </>
          ) : (
            <Button
              title={event.rrule ? 'Cancel…' : 'Cancel'}
              variant="ghost"
              loading={busy === 'cancelEvent'}
              onPress={() =>
                event.rrule
                  ? setCancelling(true)
                  : void run('cancelEvent', () => healthApi.cancelEvent(event.id, { scope: 'all' }))
              }
            />
          )}
          <Button
            title={event.rrule ? 'Delete the whole series' : 'Delete'}
            variant="ghost"
            onPress={() =>
              RNAlert.alert(
                event.rrule ? 'Delete every occurrence?' : 'Delete this event?',
                'Its reminders are removed too.',
                [
                  { text: 'Keep', style: 'cancel' },
                  {
                    text: 'Delete',
                    style: 'destructive',
                    onPress: () => void run('delete', () => healthApi.deleteEvent(event.id)),
                  },
                ],
              )
            }
          />
        </Card>
      ) : null}

      {item.link ? (
        <Button
          title={item.link.startsWith('/wallet') ? 'Open the policy' : 'Open the application'}
          variant="ghost"
          onPress={() => {
            const to = appPathFor(item.link);
            if (to) router.replace(to as Href);
          }}
        />
      ) : null}
      {item.petId && (item.kind === 'medication' || item.kind === 'refill') ? (
        <Button
          title="Open medication"
          variant="ghost"
          onPress={() => router.replace({ pathname: '/medication/[id]', params: { id: item.id } })}
        />
      ) : null}
      {item.petId && (item.kind === 'vaccination' || item.kind === 'preventive') ? (
        <Button
          title={`Open ${item.petName ?? 'pet'}’s health`}
          variant="ghost"
          onPress={() =>
            router.replace({
              pathname: '/pet/[id]/health',
              params: {
                id: item.petId!,
                tab: item.kind === 'vaccination' ? 'vaccinations' : 'preventive',
              },
            })
          }
        />
      ) : null}
    </Screen>
  );
}
