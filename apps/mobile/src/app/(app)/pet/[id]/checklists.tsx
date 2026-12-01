import {
  CHECKLIST_NOTICE,
  LIFE_STAGE_LABEL,
  formatDateUS,
  todayIn,
  type ChecklistDto,
  type ChecklistItemDto,
  type LifeStage,
} from '@pawpilot/shared';
import { Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert as RNAlert, View } from 'react-native';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { DateField } from '@/components/ui/date-field';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { reportsApi, type ChecklistData } from '@/lib/reports';
import { radius, useColors } from '@/theme';

/** Life-stage checklists: start one, tick items off together, add your own, set a reminder. */
export default function ChecklistsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { me } = useAuth();
  const c = useColors();
  const [data, setData] = useState<ChecklistData | null>(null);
  const [stage, setStage] = useState<LifeStage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [remindFor, setRemindFor] = useState<string | null>(null);
  const [remindDate, setRemindDate] = useState<string | null>(null);
  const [newItem, setNewItem] = useState<Record<string, string>>({});
  const load = useCallback(async () => {
    try {
      const d = await reportsApi.checklists(id);
      setData(d);
      setStage(
        (s) =>
          s ??
          (d.suggested && d.available.includes(d.suggested)
            ? d.suggested
            : (d.available[0] ?? null)),
      );
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [id]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  const replace = (cl: ChecklistDto) =>
    setData((d) =>
      d ? { ...d, checklists: d.checklists.map((x) => (x.id === cl.id ? cl : x)) } : d,
    );
  const act = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };
  const tick = (i: ChecklistItemDto, v: boolean) =>
    act(i.id, async () => replace(await reportsApi.updateItem(i.id, { completed: v })));

  if (!data)
    return (
      <Screen edges="none">
        {error ? <Alert tone="danger" message={error} /> : <Text tone="muted">Loading…</Text>}
      </Screen>
    );
  const today = todayIn(me?.timezone ?? 'America/New_York');
  return (
    <Screen edges="none">
      <Stack.Screen options={{ title: 'Checklists' }} />
      <Alert tone="info" message={CHECKLIST_NOTICE} />
      {error ? <Alert tone="danger" message={error} /> : null}
      {data.canEdit && data.available.length && stage ? (
        <Card>
          <ChoiceChips
            label="Start a checklist"
            options={data.available.map((s) => ({
              value: s,
              label: `${LIFE_STAGE_LABEL[s]}${s === data.suggested ? ' (suggested)' : ''}`,
            }))}
            value={stage}
            onChange={setStage}
          />
          <Button
            title="Start checklist"
            loading={busy === 'new'}
            onPress={() =>
              act('new', async () => {
                await reportsApi.startChecklist(id, stage);
                setStage(null);
                await load();
              })
            }
          />
        </Card>
      ) : null}
      {data.checklists.length === 0 ? <Text tone="muted">No checklists yet.</Text> : null}
      {data.checklists.map((cl) => (
        <Card key={cl.id}>
          <Text variant="h3" accessibilityRole="header">
            {cl.label} checklist
          </Text>
          <Text tone="muted">
            {cl.progress.done} of {cl.progress.total} done
          </Text>
          <View
            style={{
              height: 8,
              borderRadius: 99,
              backgroundColor: c.surfaceMuted,
              overflow: 'hidden',
            }}
          >
            <View
              style={{
                height: 8,
                width: `${cl.progress.total ? (cl.progress.done / cl.progress.total) * 100 : 0}%`,
                backgroundColor: c.primary,
              }}
            />
          </View>
          {cl.items
            .filter((i) => !i.hidden)
            .map((i) => (
              <View key={i.id} style={{ gap: 4, paddingVertical: 4 }}>
                <Checkbox
                  label={i.title}
                  checked={Boolean(i.completedAt)}
                  onChange={(v) => void tick(i, v)}
                />
                <Text variant="bodySm" tone="muted" style={{ marginLeft: 36 }}>
                  {[
                    i.description,
                    i.completedAt
                      ? `Done ${formatDateUS(i.completedAt.slice(0, 10))}${i.completedByName ? ` by ${i.completedByName}` : ''}`
                      : null,
                    i.reminderDate && !i.completedAt
                      ? `Reminder ${formatDateUS(i.reminderDate)}`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
                {cl.canEdit && !i.completedAt ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginLeft: 28 }}>
                    <Button
                      title={i.reminderDate ? 'Change reminder' : 'Remind me'}
                      variant="ghost"
                      onPress={() => {
                        setRemindFor(i.id);
                        setRemindDate(i.reminderDate);
                      }}
                    />
                    <Button
                      title="Hide"
                      variant="ghost"
                      loading={busy === `h${i.id}`}
                      onPress={() =>
                        act(`h${i.id}`, async () =>
                          replace(await reportsApi.updateItem(i.id, { hidden: true })),
                        )
                      }
                    />
                  </View>
                ) : null}
                {remindFor === i.id ? (
                  <View style={{ marginLeft: 36, gap: 8 }}>
                    <DateField label="Remind me on" value={remindDate} onChange={setRemindDate} />
                    <Button
                      title="Save reminder (9:00 AM)"
                      disabled={!remindDate || remindDate < today}
                      loading={busy === `r${i.id}`}
                      onPress={() =>
                        act(`r${i.id}`, async () => {
                          replace(
                            await reportsApi.setReminder(i.id, {
                              date: remindDate!,
                              time: '09:00',
                            }),
                          );
                          setRemindFor(null);
                        })
                      }
                    />
                    {i.reminderDate ? (
                      <Button
                        title="Remove reminder"
                        variant="ghost"
                        onPress={() =>
                          act(`r${i.id}`, async () => {
                            replace(
                              await reportsApi.setReminder(i.id, {
                                date: i.reminderDate!,
                                remove: true,
                              }),
                            );
                            setRemindFor(null);
                          })
                        }
                      />
                    ) : null}
                  </View>
                ) : null}
              </View>
            ))}
          {cl.progress.hidden > 0 && cl.canEdit ? (
            <Button
              title={`Show ${cl.progress.hidden} hidden item${cl.progress.hidden === 1 ? '' : 's'}`}
              variant="ghost"
              onPress={() =>
                act(`u${cl.id}`, async () => {
                  let last: ChecklistDto | null = null;
                  for (const i of cl.items.filter((x) => x.hidden))
                    last = await reportsApi.updateItem(i.id, { hidden: false });
                  if (last) replace(last);
                })
              }
            />
          ) : null}
          {cl.canEdit ? (
            <>
              <TextField
                label="Add your own item"
                value={newItem[cl.id] ?? ''}
                onChangeText={(v) => setNewItem({ ...newItem, [cl.id]: v })}
                maxLength={160}
              />
              <Button
                title="Add item"
                variant="secondary"
                disabled={!(newItem[cl.id] ?? '').trim()}
                loading={busy === `a${cl.id}`}
                onPress={() =>
                  act(`a${cl.id}`, async () => {
                    replace(await reportsApi.addItem(cl.id, newItem[cl.id]!.trim()));
                    setNewItem({ ...newItem, [cl.id]: '' });
                  })
                }
              />
              <Button
                title="Remove checklist"
                variant="ghost"
                onPress={() =>
                  RNAlert.alert(
                    `Remove the ${cl.label.toLowerCase()} checklist?`,
                    'Ticks, notes and its reminders are removed.',
                    [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Remove',
                        style: 'destructive',
                        onPress: () =>
                          void act('rm', async () => {
                            await reportsApi.deleteChecklist(cl.id);
                            await load();
                          }),
                      },
                    ],
                  )
                }
              />
            </>
          ) : null}
        </Card>
      ))}
    </Screen>
  );
}
