import {
  SPECIES_LABEL,
  formatDateUS,
  formatTimeOfDay,
  localParts,
  type CareTaskDto,
  type SitterAccessDto,
} from '@pawpilot/shared';
import { router, Stack, useFocusEffect } from 'expo-router';
import { Phone } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Linking, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusPill } from '@/components/health-ui';
import { when } from '@/components/household-ui';
import { PetAvatar } from '@/components/pet-avatar';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { householdApi, type SitterOverview } from '@/lib/household';
import { useColors } from '@/theme';

/** The sitter's one screen: pets, today's tasks, medications, instructions, who to call. */
export default function SitterScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { me, signOut } = useAuth();
  const h = me!.households[0]!;
  const [overview, setOverview] = useState<SitterOverview | null | undefined>(undefined);
  const [windows, setWindows] = useState<SitterAccessDto[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const o = await householdApi.sitterOverview();
      setOverview(o);
      if (!o) setWindows(await householdApi.sitterAccess(h.id).catch(() => []));
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [h.id]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const done = async (t: CareTaskDto, status: 'completed' | 'skipped') => {
    setBusy(t.id + status);
    setError(null);
    try {
      await householdApi.complete(t.id, {
        status,
        scheduledFor: t.nextDue,
        note: notes[t.id]?.trim() || null,
      });
      await load();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const content = () => {
    if (overview === undefined) return <Text tone="muted">Loading…</Text>;
    if (overview === null) {
      const next = windows.find((w) => w.state === 'upcoming');
      return (
        <Card style={{ gap: 8 }}>
          {next ? (
            <Alert
              tone="info"
              title={`Your access opens ${when(next.startsAt, h.timezone)}`}
              message={`From then until ${when(next.expiresAt, h.timezone)} you’ll see the pets, their instructions and your tasks here.`}
            />
          ) : windows.length ? (
            <Alert
              tone="info"
              title="Your sitting access has ended"
              message="Thanks for helping out. If you’re sitting again, the owner can open a new window and this screen fills in automatically."
            />
          ) : (
            <Alert
              tone="info"
              title="No sitting access yet"
              message="Once the owner sets your dates, everything you need will appear here."
            />
          )}
        </Card>
      );
    }
    const o = overview;
    const blocks = [
      ['Feeding', o.instructions.feeding],
      ['Medication', o.instructions.medication],
      ['Daily routine and quirks', o.instructions.careNotes],
      ['If something goes wrong', o.instructions.emergencyNotes],
      ['House notes', o.instructions.houseNotes],
    ] as const;
    const contacts = [...o.emergencyContacts, ...o.vetContacts];
    return (
      <>
        <Text tone="muted">
          {formatDateUS(o.today)} · your access runs until {when(o.access.expiresAt, h.timezone)}.
        </Text>
        <Card style={{ gap: 4 }}>
          <Text variant="h3">Reach the owner</Text>
          <Text>
            <Text weight="semibold">{o.owner.name}</Text>
            {o.owner.contact ? ` — ${o.owner.contact}` : ' — no contact details written yet.'}
          </Text>
        </Card>
        <Card style={{ gap: 12 }}>
          <Text variant="h3">{o.pets.length === 1 ? 'The pet' : 'The pets'}</Text>
          {o.pets.map((p) => (
            <Pressable
              key={p.id}
              accessibilityRole="button"
              accessibilityLabel={p.name}
              onPress={() => router.push({ pathname: '/pet/[id]', params: { id: p.id } })}
              style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}
            >
              <PetAvatar
                pet={{
                  id: p.id,
                  name: p.name,
                  species: p.species as 'dog' | 'cat',
                  hasPhoto: Boolean(p.photoVersion),
                  photoVersion: p.photoVersion,
                }}
                size={56}
              />
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="h3">
                  {p.name}{' '}
                  <Text tone="muted">
                    · {SPECIES_LABEL[p.species as 'dog' | 'cat'] ?? p.species}
                  </Text>
                </Text>
                {p.allergies.length ? (
                  <Text tone="danger" weight="semibold">
                    Allergies: {p.allergies.join(', ')}
                  </Text>
                ) : null}
                {p.medicalConditions.length ? (
                  <Text>Conditions: {p.medicalConditions.join(', ')}</Text>
                ) : null}
                {p.specialCareNotes ? <Text tone="muted">{p.specialCareNotes}</Text> : null}
              </View>
            </Pressable>
          ))}
        </Card>
        <Card style={{ gap: 10 }}>
          <Text variant="h3">Today’s tasks</Text>
          {o.todayTasks.length === 0 ? (
            <Text tone="muted">Nothing scheduled for you today.</Text>
          ) : (
            <Text tone="muted">Tap done as you go — the owner sees it right away.</Text>
          )}
          {o.todayTasks.map((t) => (
            <View
              key={t.id}
              style={{ gap: 8, borderTopWidth: 1, borderTopColor: c.border, paddingTop: 10 }}
            >
              <View
                style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}
              >
                <Text weight="semibold">{t.title}</Text>
                {t.petName ? <Text tone="muted">· {t.petName}</Text> : null}
                {t.nextDue ? (
                  <Text tone="muted">
                    ·{' '}
                    {t.time
                      ? formatTimeOfDay(localParts(new Date(t.nextDue), t.timezone).time)
                      : 'any time'}
                  </Text>
                ) : null}
                {t.nextDueStatus ? <StatusPill status={t.nextDueStatus} /> : null}
              </View>
              {t.instructions ? <Text>{t.instructions}</Text> : null}
              {t.canComplete && t.nextDueStatus !== 'completed' ? (
                <>
                  <TextField
                    label="Note (optional)"
                    value={notes[t.id] ?? ''}
                    onChangeText={(v) => setNotes((n) => ({ ...n, [t.id]: v }))}
                  />
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <View style={{ flex: 1 }}>
                      <Button
                        title="Done"
                        loading={busy === t.id + 'completed'}
                        onPress={() => done(t, 'completed')}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Button
                        title="Skip"
                        variant="secondary"
                        loading={busy === t.id + 'skipped'}
                        onPress={() => done(t, 'skipped')}
                      />
                    </View>
                  </View>
                  {t.requiresPhotoProof ? (
                    <Button
                      title="Add a photo with it"
                      variant="ghost"
                      onPress={() => router.push({ pathname: '/task/[id]', params: { id: t.id } })}
                    />
                  ) : null}
                </>
              ) : null}
            </View>
          ))}
        </Card>
        {o.medications.length ? (
          <Card style={{ gap: 8 }}>
            <Text variant="h3">Medications</Text>
            <Text tone="muted">Give exactly as written. When in doubt, call the owner.</Text>
            {o.medications.map((m, i) => (
              <View key={i} style={{ gap: 2 }}>
                <Text weight="semibold">
                  {m.name} <Text tone="muted">· {m.petName}</Text>
                </Text>
                <Text>
                  {m.dosageText}, {m.frequencyText}
                  {m.schedule ? ` (${m.schedule})` : ''}
                </Text>
                {m.instructions ? <Text tone="muted">{m.instructions}</Text> : null}
              </View>
            ))}
          </Card>
        ) : null}
        <Card style={{ gap: 10 }}>
          <Text variant="h3">Instructions from the owner</Text>
          {blocks.every(([, t]) => !t) ? (
            <Text tone="muted">The owner hasn’t written instructions yet.</Text>
          ) : null}
          {blocks
            .filter(([, t]) => t)
            .map(([label, t]) => (
              <View key={label} style={{ gap: 2 }}>
                <Text weight="semibold">{label}</Text>
                <Text>{t}</Text>
              </View>
            ))}
        </Card>
        {contacts.length ? (
          <Card style={{ gap: 10 }}>
            <Text variant="h3">Emergency and vet contacts</Text>
            {contacts.map((ct) => (
              <View key={ct.id} style={{ gap: 2 }}>
                <Text weight="semibold">
                  {ct.name}
                  {ct.organization ? <Text tone="muted"> · {ct.organization}</Text> : null}
                </Text>
                {ct.phone ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Call ${ct.phone}`}
                    onPress={() => Linking.openURL(`tel:${ct.phone}`)}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 }}
                  >
                    <Phone size={16} color={c.primaryStrong} />
                    <Text tone="primary" weight="semibold">
                      {ct.phone}
                    </Text>
                  </Pressable>
                ) : null}
                {ct.afterHoursPhone ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Call after hours ${ct.afterHoursPhone}`}
                    onPress={() => Linking.openURL(`tel:${ct.afterHoursPhone}`)}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 }}
                  >
                    <Phone size={16} color={c.primaryStrong} />
                    <Text tone="primary" weight="semibold">
                      After hours: {ct.afterHoursPhone}
                    </Text>
                  </Pressable>
                ) : null}
                {ct.address ? <Text tone="muted">{ct.address}</Text> : null}
              </View>
            ))}
          </Card>
        ) : null}
      </>
    );
  };

  return (
    <ScrollView
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={{
        padding: 16,
        paddingTop: insets.top + 16,
        paddingBottom: 48,
        gap: 14,
      }}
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
      <Stack.Screen options={{ headerShown: false }} />
      <View
        style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' }}
      >
        <Text variant="display" style={{ flex: 1 }}>
          Sitting for {h.name}
        </Text>
        <Button title="Settings" variant="ghost" onPress={() => router.push('/settings')} />
      </View>
      {error ? <Alert tone="danger" message={error} /> : null}
      {content()}
      <Button title="Sign out" variant="ghost" onPress={() => void signOut()} />
    </ScrollView>
  );
}
