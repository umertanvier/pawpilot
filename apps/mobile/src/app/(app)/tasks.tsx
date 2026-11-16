import {
  PLANS,
  TASK_TYPE_LABEL,
  formatTimeOfDay,
  type CareTaskDto,
  type ResponsibilityMatrixDto,
} from '@pawpilot/shared';
import { router, Stack, useFocusEffect } from 'expo-router';
import { Camera } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Segments, StatusPill } from '@/components/health-ui';
import { when } from '@/components/household-ui';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Text } from '@/components/ui/text';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { householdApi } from '@/lib/household';
import { radius, useColors } from '@/theme';

export default function TasksScreen() {
  const c = useColors();
  const { me } = useAuth();
  const h = me!.households[0]!;
  const [tasks, setTasks] = useState<CareTaskDto[] | null>(null);
  const [matrix, setMatrix] = useState<ResponsibilityMatrixDto | null>(null);
  const [view, setView] = useState<'list' | 'matrix'>('list');
  const [mine, setMine] = useState(false);
  const [showPaused, setShowPaused] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const [t, m] = await Promise.all([
        householdApi.tasks({ householdId: h.id, includeInactive: true, mine }),
        householdApi.matrix(h.id).catch(() => null),
      ]);
      setTasks(t);
      setMatrix(m);
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [h.id, mine]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const visible = (tasks ?? [])
    .filter((t) => showPaused || t.active)
    .sort(
      (a, b) =>
        Number(b.active) - Number(a.active) || (a.nextDue ?? '9').localeCompare(b.nextDue ?? '9'),
    );
  const canCreate = h.role !== 'sitter';

  return (
    <ScrollView
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 14 }}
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
      <Stack.Screen options={{ title: 'Care tasks' }} />
      {error ? <Alert tone="danger" message={error} /> : null}
      <Segments
        label="View"
        value={view}
        onChange={setView}
        options={[
          { value: 'list', label: 'Tasks' },
          {
            value: 'matrix',
            label: 'Who does what',
            badge: matrix ? matrix.unassignedCount + matrix.overlapCount : undefined,
          },
        ]}
      />
      {view === 'list' ? (
        <>
          <View style={{ flexDirection: 'row', gap: 16, flexWrap: 'wrap' }}>
            <Checkbox label="Only mine" checked={mine} onChange={setMine} />
            <Checkbox label="Show paused" checked={showPaused} onChange={setShowPaused} />
          </View>
          {tasks === null ? <Text tone="muted">Loading…</Text> : null}
          {tasks && visible.length === 0 ? (
            <Card style={{ gap: 8 }}>
              <Text variant="h3">
                {tasks.length === 0 ? 'No care tasks yet' : 'Nothing matches those filters'}
              </Text>
              {tasks.length === 0 ? (
                <Text tone="muted">
                  Start with the daily basics — breakfast, dinner, walks — and assign each one to a
                  person.
                </Text>
              ) : null}
            </Card>
          ) : null}
          {visible.map((t) => (
            <Pressable
              key={t.id}
              accessibilityRole="button"
              accessibilityLabel={`${t.title}${t.petName ? `, ${t.petName}` : ''}, ${t.recurrenceText}`}
              onPress={() => router.push({ pathname: '/task/[id]', params: { id: t.id } })}
            >
              <Card style={{ gap: 4 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text weight="semibold" style={{ flex: 1 }}>
                    {t.title}
                  </Text>
                  {t.requiresPhotoProof ? <Camera size={16} color={c.textMuted} /> : null}
                  {!t.active ? (
                    <View
                      style={{
                        backgroundColor: c.surfaceMuted,
                        borderRadius: radius.pill,
                        paddingHorizontal: 8,
                        paddingVertical: 2,
                      }}
                    >
                      <Text variant="caption" weight="bold" tone="muted">
                        Paused
                      </Text>
                    </View>
                  ) : t.nextDueStatus ? (
                    <StatusPill status={t.nextDueStatus} />
                  ) : null}
                </View>
                <Text variant="bodySm" tone="muted">
                  {TASK_TYPE_LABEL[t.taskType]}
                  {t.petName ? ` · ${t.petName}` : ' · Whole household'} · {t.recurrenceText}
                  {t.time ? ` at ${formatTimeOfDay(t.time)}` : ''}
                </Text>
                <Text
                  variant="bodySm"
                  tone={t.assignees.length ? 'muted' : 'danger'}
                  weight={t.assignees.length ? 'regular' : 'semibold'}
                >
                  {t.assignees.length
                    ? `Assigned to ${t.assignees.map((a) => a.name).join(', ')}`
                    : 'Nobody assigned'}
                  {t.nextDue && t.active ? ` · next ${when(t.nextDue, h.timezone)}` : ''}
                </Text>
              </Card>
            </Pressable>
          ))}
          {canCreate ? <Button title="New task" onPress={() => router.push('/task/form')} /> : null}
          {!PLANS[h.plan].features.caregiverCoordination && canCreate ? (
            <Text variant="bodySm" tone="muted">
              Assigning tasks to people is part of the Family plan.
            </Text>
          ) : null}
        </>
      ) : (
        <MatrixView matrix={matrix} tz={h.timezone} />
      )}
    </ScrollView>
  );
}

function MatrixView({ matrix, tz }: { matrix: ResponsibilityMatrixDto | null; tz: string }) {
  const c = useColors();
  if (!matrix) return <Text tone="muted">Loading…</Text>;
  if (matrix.rows.length === 0)
    return (
      <Text tone="muted">
        Nothing recurring yet. Add tasks or medications and they’ll appear here.
      </Text>
    );
  return (
    <View style={{ gap: 10 }}>
      {matrix.unassignedCount > 0 || matrix.overlapCount > 0 ? (
        <Alert
          tone="warning"
          message={`${matrix.unassignedCount ? `${matrix.unassignedCount} with nobody assigned. ` : ''}${matrix.overlapCount ? `${matrix.overlapCount} assigned to more than one person — agree who really does it.` : ''}`.trim()}
        />
      ) : (
        <Alert tone="success" message="Everything has exactly one person on it." />
      )}
      {matrix.rows.map((r) => {
        const people = r.cells
          .filter((x) => x.count > 0)
          .map((x) => matrix.members.find((m) => m.memberId === x.memberId)?.name ?? '?');
        return (
          <Pressable
            key={r.key}
            accessibilityRole={r.kind === 'task' && r.link ? 'button' : undefined}
            disabled={!(r.kind === 'task' && r.link)}
            onPress={() =>
              router.push({ pathname: '/task/[id]', params: { id: r.link!.split('task=')[1]! } })
            }
          >
            <Card
              style={{
                gap: 4,
                backgroundColor: r.unassigned
                  ? c.dangerBg
                  : r.overlapping
                    ? c.warningBg
                    : c.surface,
              }}
            >
              <Text weight="semibold">{r.responsibility}</Text>
              <Text variant="bodySm" tone="muted">
                {r.frequency}
                {r.nextDue ? ` · next ${when(r.nextDue, tz)}` : ''}
              </Text>
              <Text
                variant="bodySm"
                tone={r.unassigned ? 'danger' : 'default'}
                weight={r.unassigned || r.overlapping ? 'semibold' : 'regular'}
              >
                {r.unassigned
                  ? 'Nobody assigned'
                  : r.overlapping
                    ? `Overlap: ${people.join(', ')}`
                    : people.join(', ')}
              </Text>
            </Card>
          </Pressable>
        );
      })}
    </View>
  );
}
