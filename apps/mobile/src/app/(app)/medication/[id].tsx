import {
  MED_STATUS_LABEL,
  NOT_LOGGED_EXPLAINER,
  OCCURRENCE_STATUS_LABEL,
  addDays,
  formatDateUS,
  formatTimeOfDay,
  localParts,
  todayIn,
  zonedTimeToUtc,
  type AdherenceRowDto,
  type CalendarItemDto,
  type MedicationDto,
  type RefillDto,
} from '@pawpilot/shared';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert as RNAlert, RefreshControl, ScrollView, View } from 'react-native';
import { ProvenanceBadge, StatusPill } from '@/components/health-ui';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { DateField } from '@/components/ui/date-field';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { healthApi, shareExport } from '@/lib/health';
import { useColors } from '@/theme';

const DELIVERY: Record<string, string> = {
  queued: 'waiting to send',
  sent: 'sent to phone',
  delivered: 'delivered to phone',
  failed: 'couldn’t reach the phone',
  suppressed_quiet_hours: 'held for quiet hours',
  suppressed_pref: 'phone alerts off',
};

function when(iso: string, tz: string) {
  const p = localParts(new Date(iso), tz);
  return `${formatDateUS(p.date)}, ${formatTimeOfDay(p.time)}`;
}

export default function MedicationScreen() {
  const c = useColors();
  const { me } = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();
  const tz = me?.households[0]?.timezone ?? me?.timezone ?? 'America/New_York';
  const today = todayIn(tz);
  const [med, setMed] = useState<MedicationDto | null>(null);
  const [doses, setDoses] = useState<CalendarItemDto[]>([]);
  const [history, setHistory] = useState<AdherenceRowDto[] | null>(null);
  const [refills, setRefills] = useState<RefillDto[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [panel, setPanel] = useState<'none' | 'stop' | 'log' | 'refill'>('none');
  const [stopKind, setStopKind] = useState<'discontinued' | 'completed'>('discontinued');
  const [text, setText] = useState('');
  const [logStatus, setLogStatus] = useState<'given' | 'skipped'>('given');
  const [refillOn, setRefillOn] = useState<string | null>(today);
  const [nextRefill, setNextRefill] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const m = await healthApi.medication(id);
      setMed(m);
      const [cal, adh, rf] = await Promise.all([
        m.schedule
          ? healthApi.calendar({
              from: zonedTimeToUtc(addDays(today, -1), '00:00', tz).toISOString(),
              to: zonedTimeToUtc(addDays(today, 2), '00:00', tz).toISOString(),
              petId: m.petId,
              kinds: 'medication',
              status: 'all',
            })
          : Promise.resolve([]),
        healthApi.adherence(id, addDays(today, -13), today),
        healthApi.refills(id),
      ]);
      setDoses(cal.filter((i) => i.id === id).sort((a, b) => a.start.localeCompare(b.start)));
      setHistory(adh);
      setRefills(rf);
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [id, today, tz]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function run(key: string, fn: () => Promise<unknown>) {
    setBusy(key);
    setError(null);
    try {
      await fn();
      setPanel('none');
      setText('');
      await load();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  if (!med)
    return (
      <View style={{ flex: 1, padding: 16, backgroundColor: c.bg }}>
        {error ? <Alert tone="danger" message={error} /> : <Text tone="muted">Loading…</Text>}
      </View>
    );
  const active = med.status === 'active';
  const scheduled = (history ?? []).filter((r) => r.scheduled && new Date(r.at) <= new Date());

  return (
    <ScrollView
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 16 }}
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
      <Stack.Screen options={{ title: med.name }} />
      <View style={{ gap: 6 }}>
        <Text variant="h1">{med.name}</Text>
        <Text variant="h3">{med.dosageText}</Text>
        <Text tone="muted">{med.frequencyText}</Text>
        <ProvenanceBadge provenance={med.provenance} />
        {med.schedule ? <Text>{med.schedule.description}</Text> : null}
        {med.nextDose && active ? (
          <Text tone="muted">Next dose: {when(med.nextDose, tz)}</Text>
        ) : null}
        {med.instructions ? <Text tone="muted">{med.instructions}</Text> : null}
      </View>
      {!active ? (
        <Alert
          tone="info"
          title={MED_STATUS_LABEL[med.status]}
          message={
            med.discontinuedReason ?? 'No more reminders are sent. The dose history is kept.'
          }
        />
      ) : null}
      {error ? <Alert tone="danger" message={error} /> : null}

      {med.schedule ? (
        <Card style={{ gap: 4 }}>
          <Text variant="h3">Doses</Text>
          {doses.length === 0 ? (
            <Text tone="muted">No scheduled doses yesterday, today or tomorrow.</Text>
          ) : null}
          {doses.map((d) => {
            const done = d.status === 'completed' || d.status === 'skipped';
            const due = new Date(d.start).getTime() <= Date.now() + 2 * 3600_000;
            return (
              <View
                key={d.key}
                style={{
                  paddingVertical: 10,
                  gap: 8,
                  borderBottomWidth: 1,
                  borderBottomColor: c.border,
                }}
              >
                <View
                  style={{
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <Text weight="semibold">{when(d.start, tz)}</Text>
                  <StatusPill status={d.status} />
                </View>
                {d.status === 'unanswered' ? (
                  <Text variant="bodySm" tone="muted">
                    {NOT_LOGGED_EXPLAINER}
                  </Text>
                ) : null}
                {d.canComplete && d.reminderId && !done && due ? (
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <View style={{ flex: 1 }}>
                      <Button
                        title="Given"
                        loading={busy === `${d.key}:c`}
                        onPress={() =>
                          run(`${d.key}:c`, () =>
                            healthApi.act({
                              reminderId: d.reminderId!,
                              scheduledFor: d.start,
                              action: 'complete',
                            }),
                          )
                        }
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Button
                        title="Skipped"
                        variant="secondary"
                        loading={busy === `${d.key}:s`}
                        onPress={() =>
                          run(`${d.key}:s`, () =>
                            healthApi.act({
                              reminderId: d.reminderId!,
                              scheduledFor: d.start,
                              action: 'skip',
                            }),
                          )
                        }
                      />
                    </View>
                  </View>
                ) : null}
                {d.canComplete && d.reminderId && done ? (
                  <Button
                    title="Undo"
                    variant="ghost"
                    loading={busy === `${d.key}:r`}
                    onPress={() =>
                      run(`${d.key}:r`, () =>
                        healthApi.act({
                          reminderId: d.reminderId!,
                          scheduledFor: d.start,
                          action: 'reopen',
                        }),
                      )
                    }
                  />
                ) : null}
              </View>
            );
          })}
        </Card>
      ) : null}

      {med.canLog ? (
        panel === 'log' ? (
          <Card>
            <Text variant="h3">Log another dose</Text>
            <ChoiceChips
              label="What happened"
              value={logStatus}
              onChange={setLogStatus}
              options={
                [
                  { value: 'given', label: 'Given now' },
                  { value: 'skipped', label: 'Skipped' },
                ] as const
              }
            />
            <TextField label="Note (optional)" value={text} onChangeText={setText} />
            <Button
              title="Save"
              loading={busy === 'log'}
              onPress={() =>
                run('log', () =>
                  healthApi.logDose(med.id, {
                    status: logStatus,
                    administeredAt: new Date().toISOString(),
                    note: text.trim() || null,
                  }),
                )
              }
            />
            <Button title="Cancel" variant="ghost" onPress={() => setPanel('none')} />
          </Card>
        ) : (
          <Button title="Log another dose" variant="secondary" onPress={() => setPanel('log')} />
        )
      ) : null}

      <Card style={{ gap: 8 }}>
        <Text variant="h3">Dose history (last 2 weeks)</Text>
        <Text variant="bodySm" tone="muted">
          Reminders and logs are kept separate. “Not logged” means nobody recorded it — not that it
          wasn’t given.
        </Text>
        {scheduled.length ? (
          <Text>
            {scheduled.filter((r) => r.log?.status === 'given').length} given ·{' '}
            {scheduled.filter((r) => r.log?.status === 'skipped').length} skipped ·{' '}
            {scheduled.filter((r) => !r.log).length} not logged
          </Text>
        ) : null}
        {(history ?? []).slice(0, 30).map((r) => (
          <View
            key={`${r.at}:${r.log?.id ?? ''}`}
            style={{
              paddingVertical: 8,
              borderBottomWidth: 1,
              borderBottomColor: c.border,
              gap: 2,
            }}
          >
            <Text weight="semibold">{r.scheduled ? when(r.at, tz) : 'Extra dose'}</Text>
            {r.reminder ? (
              <Text variant="bodySm" tone="muted">
                Reminder:{' '}
                {r.reminder === 'unanswered'
                  ? 'no one logged it'
                  : OCCURRENCE_STATUS_LABEL[r.reminder].toLowerCase()}
                {r.delivery ? ` · ${DELIVERY[r.delivery] ?? r.delivery}` : ''}
              </Text>
            ) : null}
            <Text variant="bodySm">
              {r.log
                ? `${r.log.status === 'given' ? 'Given' : 'Skipped'} ${when(r.log.administeredAt, tz)}${r.log.loggedBy ? ` by ${r.log.loggedBy}` : ''}`
                : new Date(r.at) > new Date()
                  ? 'Upcoming'
                  : 'Not logged'}
            </Text>
            {r.log?.note ? (
              <Text variant="bodySm" tone="muted">
                {r.log.note}
              </Text>
            ) : null}
            {r.log && med.canLog ? (
              <Button
                title="Undo this log"
                variant="ghost"
                loading={busy === r.log.id}
                onPress={() => run(r.log!.id, () => healthApi.deleteLog(r.log!.id))}
              />
            ) : null}
          </View>
        ))}
        <Button
          title="Share dose history (CSV)"
          variant="ghost"
          loading={busy === 'csv'}
          onPress={() =>
            run('csv', () =>
              shareExport(
                `/medications/${med.id}/adherence?from=${addDays(today, -89)}&to=${today}&format=csv`,
                `${med.name.replace(/[^A-Za-z0-9]+/g, '-')}-dose-history.csv`,
                'Dose history',
              ),
            )
          }
        />
      </Card>

      <Card>
        <Text variant="h3">Refills</Text>
        <Text tone="muted">
          {med.refillDueOn ? `Next refill needed by ${formatDateUS(med.refillDueOn)}. ` : ''}
          {med.refillsRemaining !== null
            ? `${med.refillsRemaining} refill${med.refillsRemaining === 1 ? '' : 's'} left.`
            : ''}
        </Text>
        {refills.map((r) => (
          <Text key={r.id}>
            {formatDateUS(r.refilledOn)}
            {r.quantity ? ` · ${r.quantity}` : ''}
          </Text>
        ))}
        {med.canEdit ? (
          panel === 'refill' ? (
            <>
              <DateField label="Refilled on" value={refillOn} onChange={setRefillOn} max={today} />
              <DateField
                label="Next refill needed by (optional)"
                value={nextRefill}
                onChange={setNextRefill}
                optional
              />
              <Button
                title="Save refill"
                loading={busy === 'refill'}
                onPress={() =>
                  run('refill', () =>
                    healthApi.addRefill(med.id, {
                      refilledOn: refillOn,
                      quantity: med.refillQuantity,
                      nextRefillDueOn: nextRefill,
                    }),
                  )
                }
              />
              <Button title="Cancel" variant="ghost" onPress={() => setPanel('none')} />
            </>
          ) : (
            <Button
              title="Record a refill"
              variant="secondary"
              onPress={() => setPanel('refill')}
            />
          )
        ) : null}
      </Card>

      {med.canEdit ? (
        <Card>
          <Button
            title="Edit"
            variant="secondary"
            onPress={() =>
              router.push({
                pathname: '/medication/form',
                params: { petId: med.petId, id: med.id },
              })
            }
          />
          {active ? (
            panel === 'stop' ? (
              <>
                <ChoiceChips
                  label="Why"
                  value={stopKind}
                  onChange={setStopKind}
                  options={
                    [
                      { value: 'discontinued', label: 'Stopped' },
                      { value: 'completed', label: 'Course finished' },
                    ] as const
                  }
                />
                <TextField label="Note (optional)" value={text} onChangeText={setText} />
                <Button
                  title="Stop medication"
                  loading={busy === 'stop'}
                  onPress={() =>
                    run('stop', () =>
                      healthApi.setMedicationStatus(med.id, {
                        status: stopKind,
                        reason: text.trim() || null,
                      }),
                    )
                  }
                />
                <Button title="Cancel" variant="ghost" onPress={() => setPanel('none')} />
              </>
            ) : (
              <Button title="Stop medication" variant="ghost" onPress={() => setPanel('stop')} />
            )
          ) : (
            <Button
              title="Restart"
              variant="secondary"
              loading={busy === 'restart'}
              onPress={() =>
                run('restart', () => healthApi.setMedicationStatus(med.id, { status: 'active' }))
              }
            />
          )}
          <Button
            title="Delete"
            variant="ghost"
            onPress={() =>
              RNAlert.alert(
                `Delete ${med.name}?`,
                'This removes its reminders and its whole dose history. To keep the history, stop it instead.',
                [
                  { text: 'Keep', style: 'cancel' },
                  {
                    text: 'Delete',
                    style: 'destructive',
                    onPress: async () => {
                      try {
                        await healthApi.deleteMedication(med.id);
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
        </Card>
      ) : null}
    </ScrollView>
  );
}
