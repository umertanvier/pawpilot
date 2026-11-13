import {
  CARE_TYPE_LABEL,
  HEALTH_RECORD_TYPE_LABEL,
  SAFETY_COPY,
  formatDateUS,
  formatTimeOfDay,
  todayIn,
  zonedTimeToUtc,
  type MedicationDto,
  type PetDto,
  type PreventiveDto,
  type TimelineEntryDto,
  type VaccinationDto,
} from '@pawpilot/shared';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert as RNAlert, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { ProvenanceBadge, Segments, StatusPill } from '@/components/health-ui';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { healthApi, shareExport, type ReadyItem } from '@/lib/health';
import { petsApi } from '@/lib/pets';
import { useColors } from '@/theme';

type Tab = 'timeline' | 'medications' | 'vaccinations' | 'preventive' | 'ready';
const TYPES = [
  '',
  'vet_visit',
  'vaccination',
  'medication',
  'lab_report',
  'treatment',
  'observation',
  'weight',
  'follow_up',
  'other',
] as const;

export default function PetHealth() {
  const c = useColors();
  const { me } = useAuth();
  const params = useLocalSearchParams<{ id: string; tab?: Tab }>();
  const petId = params.id;
  const tz = me?.households[0]?.timezone ?? me?.timezone ?? 'America/New_York';
  const today = todayIn(tz);
  const [tab, setTab] = useState<Tab>((params.tab as Tab) ?? 'timeline');
  const [pet, setPet] = useState<PetDto | null>(null);
  const [timeline, setTimeline] = useState<TimelineEntryDto[] | null>(null);
  const [meds, setMeds] = useState<MedicationDto[] | null>(null);
  const [vacs, setVacs] = useState<VaccinationDto[] | null>(null);
  const [prev, setPrev] = useState<PreventiveDto[] | null>(null);
  const [ready, setReady] = useState<ReadyItem[]>([]);
  const [q, setQ] = useState('');
  const [type, setType] = useState<(typeof TYPES)[number]>('');
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const p = await petsApi.get(petId);
      setPet(p);
      if (!p.permissions.viewHealth) return;
      const [t, m, v, pr, r] = await Promise.all([
        healthApi.timeline({ petId, q: q.trim() || undefined, types: type || undefined }),
        healthApi.medications(petId),
        healthApi.vaccinations(petId),
        healthApi.preventive(petId),
        p.permissions.editRecords ? healthApi.ready(petId) : Promise.resolve([]),
      ]);
      setTimeline(t);
      setMeds(m);
      setVacs(v);
      setPrev(pr);
      setReady(r);
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [petId, q, type]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function run(key: string, fn: () => Promise<unknown>) {
    setBusy(key);
    try {
      await fn();
      await load();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  if (pet && !pet.permissions.viewHealth)
    return (
      <View style={{ flex: 1, padding: 16, backgroundColor: c.bg }}>
        <Alert
          tone="info"
          title="You don’t have access to health records"
          message={`Ask the household owner if you need to see ${pet.name}’s health information.`}
        />
      </View>
    );
  const canEdit = pet?.permissions.editRecords ?? false;
  const canComplete = pet?.permissions.completeTasks ?? false;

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
      <Stack.Screen options={{ title: pet ? `${pet.name}’s health` : 'Health' }} />
      <Text variant="bodySm" tone="muted">
        {SAFETY_COPY.notVetAdvice}
      </Text>
      <Segments
        label="Health sections"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'timeline', label: 'Timeline' },
          { value: 'medications', label: 'Medications' },
          { value: 'vaccinations', label: 'Vaccines' },
          { value: 'preventive', label: 'Preventive' },
          ...(canEdit
            ? [{ value: 'ready' as const, label: 'Ready to add', badge: ready.length }]
            : []),
        ]}
      />
      {error ? <Alert tone="danger" message={error} /> : null}

      {tab === 'timeline' ? (
        <View style={{ gap: 12 }}>
          <TextField
            label="Search"
            value={q}
            onChangeText={setQ}
            placeholder="e.g. limping, rabies"
            returnKeyType="search"
            onSubmitEditing={() => void load()}
          />
          <ChoiceChips
            label="Type"
            value={type}
            onChange={setType}
            options={TYPES.map((t) => ({
              value: t,
              label: t ? HEALTH_RECORD_TYPE_LABEL[t] : 'All',
            }))}
          />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {canEdit ? (
              <View style={{ flex: 1 }}>
                <Button
                  title="Add record"
                  onPress={() => router.push({ pathname: '/record/form', params: { petId } })}
                />
              </View>
            ) : null}
            <View style={{ flex: 1 }}>
              <Button
                title="Share as PDF"
                variant="secondary"
                loading={busy === 'pdf'}
                onPress={() =>
                  run('pdf', () =>
                    shareExport(
                      `/timeline?petId=${petId}&format=pdf`,
                      `${pet?.name ?? 'pet'}-health-timeline.pdf`,
                      'Health timeline',
                    ),
                  )
                }
              />
            </View>
          </View>
          <Button
            title="Share as spreadsheet (CSV)"
            variant="ghost"
            loading={busy === 'csv'}
            onPress={() =>
              run('csv', () =>
                shareExport(
                  `/timeline?petId=${petId}&format=csv`,
                  `${pet?.name ?? 'pet'}-health-timeline.csv`,
                  'Health timeline',
                ),
              )
            }
          />
          {timeline?.length === 0 ? (
            <Card>
              <Text variant="h3">{q || type ? 'Nothing matches' : 'The timeline is empty'}</Text>
              <Text tone="muted">
                Vet visits, vaccinations, medications, weights and confirmed document details appear
                here, newest first.
              </Text>
            </Card>
          ) : null}
          {(timeline ?? []).map((e) => (
            <Pressable
              key={e.key}
              accessibilityRole="button"
              onPress={() => {
                if (e.source === 'record')
                  router.push({ pathname: '/record/[id]', params: { id: e.id } });
                else if (e.source === 'medication')
                  router.push({ pathname: '/medication/[id]', params: { id: e.id } });
                else if (e.source === 'vaccination') setTab('vaccinations');
                else if (e.source === 'appointment')
                  router.push({ pathname: '/calendar', params: { date: e.date } });
              }}
            >
              <Card style={{ gap: 6 }}>
                <Text variant="caption" tone="primary" weight="bold">
                  {HEALTH_RECORD_TYPE_LABEL[e.recordType]} · {formatDateUS(e.date)}
                </Text>
                <Text weight="semibold">{e.title}</Text>
                {e.detail ? <Text tone="muted">{e.detail}</Text> : null}
                <ProvenanceBadge provenance={e.provenance} />
              </Card>
            </Pressable>
          ))}
        </View>
      ) : null}

      {tab === 'medications' ? (
        <View style={{ gap: 12 }}>
          <Text tone="muted">
            Doses are shown exactly as written on the label. PawPilot never calculates or changes
            them.
          </Text>
          {canEdit ? (
            <Button
              title="Add medication"
              onPress={() => router.push({ pathname: '/medication/form', params: { petId } })}
            />
          ) : null}
          {meds?.length === 0 ? (
            <Card>
              <Text variant="h3">No medications yet</Text>
              <Text tone="muted">
                Add one to get dose reminders, or confirm a prescription from the Inbox.
              </Text>
            </Card>
          ) : null}
          {(meds ?? []).map((m) => (
            <Pressable
              key={m.id}
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/medication/[id]', params: { id: m.id } })}
            >
              <Card style={{ gap: 4, opacity: m.status === 'active' ? 1 : 0.75 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <Text variant="h3" style={{ flex: 1 }}>
                    {m.name}
                  </Text>
                  {m.status !== 'active' ? (
                    <StatusPill status={m.status === 'completed' ? 'completed' : 'cancelled'} />
                  ) : null}
                </View>
                <Text weight="semibold">{m.dosageText}</Text>
                <Text tone="muted">{m.frequencyText}</Text>
                {m.schedule && m.status === 'active' ? (
                  <Text variant="bodySm" tone="muted">
                    {m.schedule.description}
                  </Text>
                ) : null}
                <ProvenanceBadge provenance={m.provenance} />
              </Card>
            </Pressable>
          ))}
        </View>
      ) : null}

      {tab === 'vaccinations' ? (
        <View style={{ gap: 12 }}>
          <Text tone="muted">
            Next due dates come only from you or from a document you confirmed — PawPilot never
            estimates them.
          </Text>
          {canEdit ? (
            <Button
              title="Add vaccination"
              onPress={() =>
                router.push({
                  pathname: '/vaccination/form',
                  params: { petId, species: pet?.species ?? 'dog' },
                })
              }
            />
          ) : null}
          {vacs?.length === 0 ? (
            <Card>
              <Text variant="h3">No vaccinations recorded</Text>
            </Card>
          ) : null}
          {(vacs ?? []).map((v) => (
            <Pressable
              key={v.id}
              accessibilityRole="button"
              disabled={!v.canEdit}
              onPress={() =>
                router.push({
                  pathname: '/vaccination/form',
                  params: { petId, id: v.id, species: pet?.species ?? 'dog' },
                })
              }
            >
              <Card style={{ gap: 4 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <Text variant="h3" style={{ flex: 1 }}>
                    {v.vaccineName}
                  </Text>
                  {v.nextDueOn ? <StatusPill status={v.dueStatus} /> : null}
                </View>
                <Text tone="muted">
                  Given {formatDateUS(v.administeredOn)}
                  {v.clinicName ? ` · ${v.clinicName}` : ''}
                </Text>
                <Text>
                  {v.nextDueOn
                    ? `Next due ${formatDateUS(v.nextDueOn)} (${v.nextDueProvenance === 'document_confirmed' ? 'from a document you confirmed' : 'date you entered'})`
                    : 'No next due date entered'}
                </Text>
                <ProvenanceBadge provenance={v.provenance} />
              </Card>
            </Pressable>
          ))}
        </View>
      ) : null}

      {tab === 'preventive' ? (
        <View style={{ gap: 12 }}>
          {canEdit ? (
            <Button
              title="Add preventive care"
              onPress={() => router.push({ pathname: '/preventive/form', params: { petId } })}
            />
          ) : null}
          {prev?.length === 0 ? (
            <Card>
              <Text variant="h3">Nothing set up yet</Text>
              <Text tone="muted">
                Add a monthly heartworm chew, flea treatment or grooming so everyone knows when it’s
                due.
              </Text>
            </Card>
          ) : null}
          {(prev ?? []).map((p) => {
            const at =
              p.nextDueOn && p.reminderId
                ? zonedTimeToUtc(p.nextDueOn, p.time, tz).toISOString()
                : null;
            return (
              <Card key={p.id} style={{ gap: 6 }}>
                <Text variant="caption" tone="primary" weight="bold">
                  {CARE_TYPE_LABEL[p.careType]}
                </Text>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <Text variant="h3" style={{ flex: 1 }}>
                    {p.title}
                  </Text>
                  {p.active && p.nextDueOn ? <StatusPill status={p.dueStatus} /> : null}
                </View>
                <Text tone="muted">
                  {p.recurrenceText} at {formatTimeOfDay(p.time)}
                  {p.lastCompletedOn ? ` · Last done ${formatDateUS(p.lastCompletedOn)}` : ''}
                </Text>
                {p.active ? (
                  p.nextDueOn ? (
                    <Text>Next due {formatDateUS(p.nextDueOn)}</Text>
                  ) : null
                ) : (
                  <Text tone="muted">Paused — no reminders.</Text>
                )}
                {canComplete && p.active && at && p.nextDueOn && p.nextDueOn <= today ? (
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <View style={{ flex: 1 }}>
                      <Button
                        title="Mark done"
                        loading={busy === `${p.id}:c`}
                        onPress={() =>
                          run(`${p.id}:c`, () =>
                            healthApi.act({
                              reminderId: p.reminderId!,
                              scheduledFor: at,
                              action: 'complete',
                            }),
                          )
                        }
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Button
                        title="Skip"
                        variant="secondary"
                        loading={busy === `${p.id}:s`}
                        onPress={() =>
                          run(`${p.id}:s`, () =>
                            healthApi.act({
                              reminderId: p.reminderId!,
                              scheduledFor: at,
                              action: 'skip',
                            }),
                          )
                        }
                      />
                    </View>
                  </View>
                ) : null}
                {p.canEdit ? (
                  <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                    <Button
                      title="Edit"
                      variant="ghost"
                      onPress={() =>
                        router.push({ pathname: '/preventive/form', params: { petId, id: p.id } })
                      }
                    />
                    <Button
                      title={p.active ? 'Pause' : 'Resume'}
                      variant="ghost"
                      loading={busy === `${p.id}:a`}
                      onPress={() =>
                        run(`${p.id}:a`, () =>
                          healthApi.savePreventive({ active: !p.active }, p.id),
                        )
                      }
                    />
                    <Button
                      title="Delete"
                      variant="ghost"
                      onPress={() =>
                        RNAlert.alert(
                          `Delete ${p.title}?`,
                          'Its reminders and history are removed. To keep the history, pause it instead.',
                          [
                            { text: 'Keep', style: 'cancel' },
                            {
                              text: 'Delete',
                              style: 'destructive',
                              onPress: () =>
                                void run(`${p.id}:d`, () => healthApi.deletePreventive(p.id)),
                            },
                          ],
                        )
                      }
                    />
                  </View>
                ) : null}
              </Card>
            );
          })}
        </View>
      ) : null}

      {tab === 'ready' ? <ReadyList items={ready} today={today} onChanged={load} /> : null}
    </ScrollView>
  );
}

function ReadyList({
  items,
  today,
  onChanged,
}: {
  items: ReadyItem[];
  today: string;
  onChanged: () => Promise<void>;
}) {
  const [added, setAdded] = useState<string[]>([]);
  if (!items.length)
    return (
      <View style={{ gap: 12 }}>
        {added.map((a) => (
          <Alert key={a} tone="success" message={a} />
        ))}
        <Card>
          <Text variant="h3">Nothing waiting</Text>
          <Text tone="muted">
            When you confirm a medication, vaccination or other health detail from a document, it
            shows up here so you can add it.
          </Text>
        </Card>
      </View>
    );
  return (
    <View style={{ gap: 12 }}>
      {added.map((a) => (
        <Alert key={a} tone="success" message={a} />
      ))}
      <Text tone="muted">
        You confirmed these from documents. Check them, change anything, then add them — they’ll be
        labeled “From a document you confirmed”.
      </Text>
      {items.map((i) => (
        <ReadyCard
          key={i.id}
          item={i}
          today={today}
          onDone={async (msg) => {
            if (msg) setAdded((l) => [msg, ...l]);
            await onChanged();
          }}
        />
      ))}
    </View>
  );
}

const READY_LABEL: Record<ReadyItem['kind'], [string, string]> = {
  medication: ['Medication', 'Add to Medications'],
  vaccination: ['Vaccination', 'Add to Vaccinations'],
  treatment: ['Treatment', 'Add to timeline'],
  follow_up: ['Follow-up instructions', 'Add to timeline'],
  lab_result: ['Lab result', 'Add to timeline'],
  condition: ['Condition', 'Add to timeline'],
};

function ReadyCard({
  item,
  today,
  onDone,
}: {
  item: ReadyItem;
  today: string;
  onDone: (msg: string | null) => Promise<void>;
}) {
  const s = item.suggestion;
  const init = (k: string) => (s[k] === null || s[k] === undefined ? '' : String(s[k]));
  const fields: [string, string][] =
    item.kind === 'medication'
      ? [
          ['name', 'Name and strength'],
          ['dosageText', 'Dose — as written'],
          ['frequencyText', 'How often — as written'],
          ['instructions', 'Instructions'],
          ['startDate', 'Start date (YYYY-MM-DD)'],
          ['endDate', 'End date (YYYY-MM-DD)'],
          ['refillQuantity', 'Quantity per fill'],
        ]
      : item.kind === 'vaccination'
        ? [
            ['vaccineName', 'Vaccine'],
            ['administeredOn', 'Date given (YYYY-MM-DD)'],
            ['nextDueOn', 'Next due (from the document)'],
            ['lotNumber', 'Lot number'],
          ]
        : [
            ['title', 'Title'],
            ['occurredOn', 'Date (YYYY-MM-DD)'],
            ['description', 'Details'],
          ];
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(fields.map(([k]) => [k, init(k) || (k === 'occurredOn' ? today : '')])),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<'add' | 'dismiss' | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function add() {
    setBusy('add');
    setError(null);
    setErrors({});
    try {
      const body: Record<string, unknown> = Object.fromEntries(
        Object.entries(values).map(([k, v]) => [k, v.trim() === '' ? null : v.trim()]),
      );
      if (item.kind !== 'medication' && item.kind !== 'vaccination')
        body.recordType = init('recordType') || 'other';
      if (
        item.kind === 'medication' &&
        s.refillsRemaining !== null &&
        s.refillsRemaining !== undefined
      )
        body.refillsRemaining = Number(s.refillsRemaining);
      const r = await healthApi.addReady(item.id, body);
      await onDone(
        `Added to ${r.table === 'medications' ? 'Medications' : r.table === 'vaccinations' ? 'Vaccinations' : 'the health timeline'}.`,
      );
    } catch (e) {
      const f = (e as { fields?: Record<string, string> }).fields;
      if (f && Object.keys(f).length) setErrors(f);
      else setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card>
      <Text variant="caption" tone="primary" weight="bold">
        {READY_LABEL[item.kind][0]}
        {item.documentTitle ? ` · from “${item.documentTitle}”` : ''}
      </Text>
      {error ? <Alert tone="danger" message={error} /> : null}
      {fields.map(([k, label]) => (
        <TextField
          key={k}
          label={label}
          value={values[k]}
          onChangeText={(t) => setValues((v) => ({ ...v, [k]: t }))}
          error={errors[k]}
          autoCapitalize="none"
        />
      ))}
      {item.kind === 'vaccination' ? (
        <Text variant="bodySm" tone="muted">
          If you change the due date, it’s saved as a date you entered.
        </Text>
      ) : null}
      <Button title={READY_LABEL[item.kind][1]} loading={busy === 'add'} onPress={add} />
      <Button
        title="Don’t add"
        variant="ghost"
        loading={busy === 'dismiss'}
        onPress={async () => {
          setBusy('dismiss');
          try {
            await healthApi.dismissReady(item.id);
            await onDone(null);
          } catch (e) {
            setError(errorMessage(e));
          } finally {
            setBusy(null);
          }
        }}
      />
    </Card>
  );
}
