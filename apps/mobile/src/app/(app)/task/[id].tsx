import { TASK_TYPE_LABEL, formatTimeOfDay, type CareTaskDto } from '@pawpilot/shared';
import * as ImagePicker from 'expo-image-picker';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert as RNAlert, RefreshControl, ScrollView, View } from 'react-native';
import { StatusPill } from '@/components/health-ui';
import { when } from '@/components/household-ui';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { householdApi } from '@/lib/household';
import { useColors } from '@/theme';

export default function TaskScreen() {
  const c = useColors();
  const { me } = useAuth();
  const tz = me?.households[0]?.timezone ?? 'America/New_York';
  const { id } = useLocalSearchParams<{ id: string }>();
  const [task, setTask] = useState<CareTaskDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [photo, setPhoto] = useState<{ uri: string; width: number; height: number } | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setTask(await householdApi.task(id));
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [id]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function run(key: string, fn: () => Promise<unknown>, done: string) {
    setBusy(key);
    setError(null);
    try {
      await fn();
      setNotice(done);
      await load();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  const pickPhoto = async (source: 'camera' | 'library') => {
    const perm =
      source === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setError(
        source === 'camera'
          ? 'Camera access is off. You can turn it on in your phone’s Settings.'
          : 'Photo access is off. You can turn it on in your phone’s Settings.',
      );
      return;
    }
    const opts: ImagePicker.ImagePickerOptions = {
      mediaTypes: ['images'],
      quality: 1,
      exif: false,
    };
    const res =
      source === 'camera'
        ? await ImagePicker.launchCameraAsync(opts)
        : await ImagePicker.launchImageLibraryAsync(opts);
    const a = res.canceled ? null : res.assets[0];
    if (a) setPhoto({ uri: a.uri, width: a.width, height: a.height });
  };

  if (!task)
    return (
      <View style={{ flex: 1, padding: 16, backgroundColor: c.bg }}>
        <Stack.Screen options={{ title: 'Task' }} />
        {error ? <Alert tone="danger" message={error} /> : <Text tone="muted">Loading…</Text>}
      </View>
    );
  const dueNow = Boolean(
    task.nextDue &&
    task.nextDueStatus &&
    ['scheduled', 'notified', 'acknowledged', 'unanswered'].includes(task.nextDueStatus),
  );

  const complete = (status: 'completed' | 'skipped') => {
    if (status === 'completed' && task.requiresPhotoProof && !photo) {
      setError('This task needs a photo to be marked done.');
      return;
    }
    return run(
      status,
      async () => {
        const done = await householdApi.complete(task.id, {
          status,
          scheduledFor: dueNow ? task.nextDue : null,
          note: note.trim() || null,
        });
        if (photo && status === 'completed')
          await householdApi.uploadCompletionPhoto(done.id, photo.uri, photo.width, photo.height);
        setNote('');
        setPhoto(null);
      },
      status === 'completed' ? 'Marked done.' : 'Skipped.',
    );
  };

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
      <Stack.Screen options={{ title: task.title }} />
      {notice ? <Alert tone="success" message={notice} /> : null}
      {error ? <Alert tone="danger" message={error} /> : null}
      <View style={{ gap: 6 }}>
        <Text variant="h1">{task.title}</Text>
        <Text tone="muted">
          {TASK_TYPE_LABEL[task.taskType]}
          {task.petName ? ` · ${task.petName}` : ' · Whole household'} · {task.recurrenceText}
          {task.time ? ` at ${formatTimeOfDay(task.time)}` : ''}
        </Text>
        <Text
          tone={task.assignees.length ? 'default' : 'danger'}
          weight={task.assignees.length ? 'regular' : 'semibold'}
        >
          {task.assignees.length
            ? `Assigned to ${task.assignees.map((a) => a.name).join(', ')}`
            : 'Nobody assigned yet'}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text tone="muted">
            {task.nextDue
              ? `Next: ${when(task.nextDue, tz)}`
              : task.active
                ? 'No more occurrences'
                : 'Paused'}
          </Text>
          {task.nextDueStatus && task.active ? <StatusPill status={task.nextDueStatus} /> : null}
        </View>
        {task.instructions ? (
          <View style={{ marginTop: 4 }}>
            <Text weight="semibold">How to do it</Text>
            <Text>{task.instructions}</Text>
          </View>
        ) : null}
        {task.notes ? <Text tone="muted">{task.notes}</Text> : null}
      </View>

      {task.canComplete && task.active ? (
        <Card style={{ gap: 10 }}>
          <Text variant="h3">
            {dueNow
              ? `Log the ${task.nextDueStatus === 'unanswered' ? 'missed' : 'next'} one`
              : 'Log it as done now'}
          </Text>
          <TextField
            label="Note (optional)"
            value={note}
            onChangeText={setNote}
            placeholder="e.g. Ate everything"
          />
          <Text variant="bodySm" weight="semibold">
            Photo {task.requiresPhotoProof ? '(required for this task)' : '(optional)'}
            {photo ? ' · attached' : ''}
          </Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Button title="Take photo" variant="secondary" onPress={() => pickPhoto('camera')} />
            </View>
            <View style={{ flex: 1 }}>
              <Button
                title={photo ? 'Change photo' : 'Choose photo'}
                variant="secondary"
                onPress={() => pickPhoto('library')}
              />
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Button
                title="Mark done"
                loading={busy === 'completed'}
                onPress={() => complete('completed')}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Button
                title="Skip"
                variant="secondary"
                loading={busy === 'skipped'}
                onPress={() => complete('skipped')}
              />
            </View>
          </View>
        </Card>
      ) : null}

      <View style={{ gap: 8 }}>
        <Text variant="h3">Recent history</Text>
        {task.recentCompletions.length === 0 ? <Text tone="muted">Nothing logged yet.</Text> : null}
        {task.recentCompletions.map((h) => (
          <Card key={h.id} style={{ gap: 4 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <StatusPill status={h.status} />
              <Text style={{ flex: 1 }}>
                {h.completedBy ?? 'Someone'} · {when(h.completedAt, tz)}
              </Text>
            </View>
            {h.scheduledFor ? (
              <Text variant="bodySm" tone="muted">
                For {when(h.scheduledFor, tz)}
              </Text>
            ) : null}
            {h.note ? <Text tone="muted">“{h.note}”</Text> : null}
            {h.hasPhoto ? (
              <Text variant="bodySm" tone="muted">
                Photo attached
              </Text>
            ) : null}
            {task.canComplete ? (
              <Button
                title="Undo"
                variant="ghost"
                loading={busy === h.id}
                onPress={() => run(h.id, () => householdApi.undo(h.id), 'The entry was undone.')}
              />
            ) : null}
          </Card>
        ))}
      </View>

      {task.canEdit ? (
        <View style={{ gap: 8 }}>
          <Button
            title="Edit"
            variant="secondary"
            onPress={() => router.push({ pathname: '/task/form', params: { id: task.id } })}
          />
          <Button
            title={task.active ? 'Pause' : 'Resume'}
            variant="secondary"
            loading={busy === 'toggle'}
            onPress={() =>
              run(
                'toggle',
                () => householdApi.updateTask(task.id, { active: !task.active }),
                task.active ? 'Paused — no reminders until you resume it.' : 'Active again.',
              )
            }
          />
          <Button
            title="Delete task"
            variant="ghost"
            onPress={() =>
              RNAlert.alert(
                'Delete this task?',
                'Its reminders stop and its history is removed. Pausing keeps the history.',
                [
                  { text: 'Keep', style: 'cancel' },
                  {
                    text: 'Delete',
                    style: 'destructive',
                    onPress: async () => {
                      try {
                        await householdApi.deleteTask(task.id);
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
        </View>
      ) : null}
    </ScrollView>
  );
}
