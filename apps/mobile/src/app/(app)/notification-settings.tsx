import {
  ACTIVE_CATEGORIES,
  NOTIFICATION_CATEGORY_LABEL,
  type CalendarFeedDto,
  type NotificationCategory,
  type NotificationPrefsDto,
  type PushDeviceDto,
} from '@pawpilot/shared';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, Share, Switch, View } from 'react-native';
import { TimeField } from '@/components/health-ui';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { healthApi } from '@/lib/health';
import { registerForPush, type PushStatus } from '@/lib/notifications';
import { useColors } from '@/theme';

export default function NotificationSettings() {
  const c = useColors();
  const { me } = useAuth();
  const [prefs, setPrefs] = useState<NotificationPrefsDto | null>(null);
  const [devices, setDevices] = useState<PushDeviceDto[]>([]);
  const [feeds, setFeeds] = useState<CalendarFeedDto[]>([]);
  const [push, setPush] = useState<PushStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [newUrl, setNewUrl] = useState<string | null>(null);
  const householdId = me?.households[0]?.id ?? '';

  const load = useCallback(async () => {
    try {
      const [p, d, f, s] = await Promise.all([
        healthApi.prefs(),
        healthApi.devices(),
        healthApi.feeds(),
        registerForPush(false),
      ]);
      setPrefs(p);
      setDevices(d);
      setFeeds(f.filter((x) => x.householdId === householdId));
      setPush(s);
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [householdId]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function save(patch: Record<string, unknown>) {
    try {
      setPrefs(await healthApi.savePrefs(patch));
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  if (!prefs)
    return (
      <Screen edges="none">
        {error ? <Alert tone="danger" message={error} /> : <Text tone="muted">Loading…</Text>}
      </Screen>
    );
  const toggle = (cat: NotificationCategory, ch: 'push' | 'email', value: boolean) => {
    const next = { ...prefs.channels[cat], [ch]: value };
    setPrefs({ ...prefs, channels: { ...prefs.channels, [cat]: next } });
    void save({ channels: { [cat]: next } });
  };
  const quiet = Boolean(prefs.quietHoursStart);

  return (
    <Screen edges="none">
      {error ? <Alert tone="danger" message={error} /> : null}

      <Card>
        <Text variant="h3">This phone</Text>
        {push?.state === 'registered' ? (
          <Text tone="success" weight="semibold">
            Reminders will arrive on this phone.
          </Text>
        ) : push?.state === 'denied' ? (
          <>
            <Text tone="muted">
              Notifications are turned off for PawPilot in your phone’s settings.
            </Text>
            <Button
              title="Open phone settings"
              variant="secondary"
              onPress={() => void Linking.openSettings()}
            />
          </>
        ) : (
          <>
            <Text tone="muted">
              {push?.state === 'unavailable'
                ? push.reason
                : 'Get dose and appointment reminders on this phone.'}
            </Text>
            <Button
              title="Turn on phone reminders"
              loading={busy === 'push'}
              onPress={async () => {
                setBusy('push');
                setPush(await registerForPush(true));
                setDevices(await healthApi.devices().catch(() => devices));
                setBusy(null);
              }}
            />
          </>
        )}
      </Card>

      <Card style={{ gap: 4 }}>
        <Text variant="h3">What reaches you</Text>
        <Text variant="bodySm" tone="muted">
          Everything shows in Notifications in the app. Choose what also goes to your phone or
          email.
        </Text>
        {!prefs.emailConfigured ? (
          <Text variant="bodySm" tone="muted">
            Email reminders aren’t available yet.
          </Text>
        ) : null}
        {ACTIVE_CATEGORIES.map((cat) => (
          <View
            key={cat}
            style={{
              paddingVertical: 10,
              borderBottomWidth: 1,
              borderBottomColor: c.border,
              gap: 6,
            }}
          >
            <Text weight="semibold">{NOTIFICATION_CATEGORY_LABEL[cat]}</Text>
            <View style={{ flexDirection: 'row', gap: 20 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Switch
                  accessibilityLabel={`${NOTIFICATION_CATEGORY_LABEL[cat]} on your phone`}
                  value={prefs.channels[cat].push}
                  disabled={cat === 'account' && !prefs.channels[cat].email}
                  onValueChange={(x) => toggle(cat, 'push', x)}
                />
                <Text>Phone</Text>
              </View>
              {prefs.emailConfigured ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Switch
                    accessibilityLabel={`${NOTIFICATION_CATEGORY_LABEL[cat]} by email`}
                    value={prefs.channels[cat].email}
                    disabled={cat === 'account' && !prefs.channels[cat].push}
                    onValueChange={(x) => toggle(cat, 'email', x)}
                  />
                  <Text>Email</Text>
                </View>
              ) : null}
            </View>
          </View>
        ))}
      </Card>

      <Card>
        <Text variant="h3">Quiet hours</Text>
        <Text variant="bodySm" tone="muted">
          Phone alerts wait until quiet hours end ({prefs.timezone.replace(/_/g, ' ')}).
        </Text>
        <Checkbox
          label="Use quiet hours"
          checked={quiet}
          onChange={(x) =>
            void save(
              x
                ? { quietHoursStart: '22:00', quietHoursEnd: '07:00' }
                : { quietHoursStart: null, quietHoursEnd: null },
            )
          }
        />
        {quiet ? (
          <>
            <TimeField
              label="From"
              value={prefs.quietHoursStart!}
              onChange={(t) =>
                void save({ quietHoursStart: t, quietHoursEnd: prefs.quietHoursEnd })
              }
            />
            <TimeField
              label="Until"
              value={prefs.quietHoursEnd!}
              onChange={(t) =>
                void save({ quietHoursStart: prefs.quietHoursStart, quietHoursEnd: t })
              }
            />
            <Checkbox
              label="Medication reminders still come through"
              checked={prefs.quietHoursBypass.includes('medication')}
              onChange={(x) => {
                const set = new Set(prefs.quietHoursBypass);
                if (x) set.add('medication');
                else set.delete('medication');
                void save({ quietHoursBypass: [...set] });
              }}
            />
          </>
        ) : null}
      </Card>

      <Card>
        <Text variant="h3">If nobody logs a dose</Text>
        <Text variant="bodySm" tone="muted">
          One gentle follow-up. It never says the dose was missed — only that nobody logged it.
        </Text>
        <ChoiceChips
          label="Send it after"
          value={String(prefs.missedFollowupMinutes)}
          onChange={(x) => void save({ missedFollowupMinutes: Number(x) })}
          options={[
            { value: '30', label: '30 min' },
            { value: '60', label: '1 hour' },
            { value: '120', label: '2 hours' },
            { value: '240', label: '4 hours' },
          ]}
        />
      </Card>

      <Card>
        <Text variant="h3">Phones</Text>
        {devices.length === 0 ? <Text tone="muted">No phones yet.</Text> : null}
        {devices.map((d) => (
          <View key={d.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Text weight="semibold">
                {d.deviceName ?? (d.platform === 'ios' ? 'iPhone' : 'Android phone')}
              </Text>
              <Text variant="bodySm" tone="muted">
                {d.active
                  ? 'Receiving notifications'
                  : 'Not receiving — open the app on that phone'}
              </Text>
            </View>
            <Button
              title="Remove"
              variant="ghost"
              loading={busy === d.id}
              onPress={async () => {
                setBusy(d.id);
                await healthApi.removeDevice({ id: d.id }).catch((e) => setError(errorMessage(e)));
                setDevices(devices.filter((x) => x.id !== d.id));
                setBusy(null);
              }}
            />
          </View>
        ))}
      </Card>

      <Card>
        <Text variant="h3">Private calendar link</Text>
        <Text variant="bodySm" tone="muted">
          Add PawPilot to Google, Apple or Outlook Calendar (read-only, updates about every hour).
          Anyone with the link can see it, so keep it private.
        </Text>
        {newUrl ? (
          <>
            <Text weight="semibold" tone="success">
              Your new link is ready. It won’t be shown again.
            </Text>
            <Button
              title="Share or copy the link"
              onPress={() => void Share.share({ message: newUrl })}
            />
            <Button
              title="Add to Apple Calendar"
              variant="secondary"
              onPress={() => void Linking.openURL(newUrl.replace(/^https?:/, 'webcal:'))}
            />
          </>
        ) : null}
        {feeds.map((f) => (
          <View key={f.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={{ flex: 1 }}>
              {f.lastAccessedAt ? 'In use by a calendar app' : 'Not used by a calendar app yet'}
            </Text>
            <Button
              title="Turn off"
              variant="ghost"
              loading={busy === f.id}
              onPress={async () => {
                setBusy(f.id);
                await healthApi.revokeFeed(f.id).catch((e) => setError(errorMessage(e)));
                setFeeds(feeds.filter((x) => x.id !== f.id));
                setNewUrl(null);
                setBusy(null);
              }}
            />
          </View>
        ))}
        <Button
          title={feeds.length ? 'Make a new link (turns off the old one)' : 'Make a calendar link'}
          variant="secondary"
          loading={busy === 'feed'}
          onPress={async () => {
            setBusy('feed');
            try {
              const f = await healthApi.createFeed(householdId);
              setNewUrl(f.url ?? null);
              setFeeds([f]);
            } catch (e) {
              setError(errorMessage(e));
            } finally {
              setBusy(null);
            }
          }}
        />
      </Card>
    </Screen>
  );
}
