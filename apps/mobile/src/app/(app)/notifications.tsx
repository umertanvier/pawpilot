import type { NotificationDto } from '@pawpilot/shared';
import { router, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Segments } from '@/components/health-ui';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Text } from '@/components/ui/text';
import { errorMessage } from '@/lib/api';
import { healthApi } from '@/lib/health';
import { appPathFor } from '@/lib/notifications';
import { useColors } from '@/theme';

const OPEN = new Set(['scheduled', 'notified', 'acknowledged', 'unanswered']);

function ago(iso: string) {
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (s < 60) return 'Just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} hr ago`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export default function NotificationsScreen() {
  const c = useColors();
  const [filter, setFilter] = useState<'all' | 'unread' | 'archived'>('all');
  const [page, setPage] = useState<{
    items: NotificationDto[];
    unread: number;
    nextBefore: string | null;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setPage(await healthApi.notifications(filter));
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [filter]);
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

  return (
    <ScrollView
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}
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
      <Segments
        label="Show"
        value={filter}
        onChange={setFilter}
        options={
          [
            { value: 'all', label: 'All' },
            { value: 'unread', label: 'Unread' },
            { value: 'archived', label: 'Archived' },
          ] as const
        }
      />
      {page && page.unread > 0 && filter !== 'archived' ? (
        <Button
          title="Mark all as read"
          variant="secondary"
          loading={busy === 'all'}
          onPress={() => run('all', () => healthApi.mark({ all: true, action: 'read' }))}
        />
      ) : null}
      {error ? <Alert tone="danger" message={error} /> : null}
      {page && page.items.length === 0 ? (
        <Card>
          <Text variant="h3">
            {filter === 'unread'
              ? 'You’re all caught up'
              : filter === 'archived'
                ? 'Nothing archived'
                : 'No notifications yet'}
          </Text>
          {filter === 'all' ? (
            <Text tone="muted">
              Reminders for doses, appointments, vaccinations and preventive care appear here.
            </Text>
          ) : null}
        </Card>
      ) : null}
      {(page?.items ?? []).map((n) => {
        const o = n.occurrence;
        const canAct = o && o.canComplete && OPEN.has(o.status);
        const isDose = o?.sourceType === 'medication_schedule';
        return (
          <Card key={n.id} style={{ gap: 8, borderWidth: n.readAt ? 0 : 1, borderColor: c.info }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${n.readAt ? '' : 'Unread. '}${n.title}. ${n.body}`}
              onPress={() => {
                if (!n.readAt) void healthApi.mark({ ids: [n.id], action: 'read' }).catch(() => {});
                const to = appPathFor(n.deepLink);
                if (to) router.push(to as Href);
              }}
              style={{ gap: 4 }}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                <Text weight="semibold" style={{ flex: 1 }}>
                  {n.title}
                </Text>
                <Text variant="caption" tone="muted">
                  {ago(n.createdAt)}
                </Text>
              </View>
              <Text tone="muted">{n.body}</Text>
            </Pressable>
            {o && !OPEN.has(o.status) ? (
              <Text variant="bodySm" tone="success" weight="semibold">
                {o.status === 'completed'
                  ? isDose
                    ? 'Logged as given'
                    : 'Done'
                  : o.status === 'skipped'
                    ? 'Logged as skipped'
                    : ''}
              </Text>
            ) : null}
            {canAct ? (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Button
                    title={isDose ? 'Given' : 'Done'}
                    loading={busy === `${n.id}:c`}
                    onPress={() =>
                      run(`${n.id}:c`, () =>
                        healthApi.act({
                          reminderId: o.reminderId,
                          scheduledFor: o.scheduledFor,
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
                    loading={busy === `${n.id}:s`}
                    onPress={() =>
                      run(`${n.id}:s`, () =>
                        healthApi.act({
                          reminderId: o.reminderId,
                          scheduledFor: o.scheduledFor,
                          action: 'skip',
                        }),
                      )
                    }
                  />
                </View>
              </View>
            ) : null}
            <View style={{ flexDirection: 'row', gap: 4, flexWrap: 'wrap' }}>
              {canAct ? (
                <Button
                  title="In 15 min"
                  variant="ghost"
                  onPress={() =>
                    run(`${n.id}:z`, () =>
                      healthApi.act({
                        reminderId: o.reminderId,
                        scheduledFor: o.scheduledFor,
                        action: 'snooze',
                        snoozeMinutes: 15,
                      }),
                    )
                  }
                />
              ) : null}
              {filter !== 'archived' ? (
                <Button
                  title={n.readAt ? 'Mark unread' : 'Mark read'}
                  variant="ghost"
                  onPress={() =>
                    run(`${n.id}:r`, () =>
                      healthApi.mark({ ids: [n.id], action: n.readAt ? 'unread' : 'read' }),
                    )
                  }
                />
              ) : null}
              <Button
                title={n.archivedAt ? 'Restore' : 'Archive'}
                variant="ghost"
                onPress={() =>
                  run(`${n.id}:a`, () =>
                    healthApi.mark({ ids: [n.id], action: n.archivedAt ? 'unarchive' : 'archive' }),
                  )
                }
              />
            </View>
          </Card>
        );
      })}
      {page?.nextBefore ? (
        <Button
          title="Show older"
          variant="secondary"
          loading={busy === 'more'}
          onPress={async () => {
            setBusy('more');
            try {
              const next = await healthApi.notifications(filter, page.nextBefore!);
              setPage({ ...next, items: [...page.items, ...next.items] });
            } catch (e) {
              setError(errorMessage(e));
            } finally {
              setBusy(null);
            }
          }}
        />
      ) : null}
      <Button
        title="Notification settings"
        variant="ghost"
        onPress={() => router.push('/notification-settings')}
      />
    </ScrollView>
  );
}
