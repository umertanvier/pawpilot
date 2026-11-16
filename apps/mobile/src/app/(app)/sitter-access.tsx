import { PLANS, type CareTaskDto, type PetDto, type SitterAccessDto } from '@pawpilot/shared';
import { router, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert as RNAlert, RefreshControl, ScrollView, View } from 'react-native';
import { SITTER_STATE, when } from '@/components/household-ui';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Text } from '@/components/ui/text';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { householdApi } from '@/lib/household';
import { petsApi } from '@/lib/pets';
import { radius, useColors } from '@/theme';

/** The owner's view of Sitter Mode: windows, instructions, sitter tasks, ending early. */
export default function SitterAccessScreen() {
  const c = useColors();
  const { me } = useAuth();
  const h = me!.households[0]!;
  const isOwner = h.role === 'owner';
  const [access, setAccess] = useState<SitterAccessDto[] | null>(null);
  const [pets, setPets] = useState<PetDto[]>([]);
  const [tasks, setTasks] = useState<CareTaskDto[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const [a, p, t] = await Promise.all([
        householdApi.sitterAccess(h.id),
        petsApi.list(),
        householdApi.tasks({ householdId: h.id, includeInactive: true }),
      ]);
      setAccess(a);
      setPets(p);
      setTasks(t.filter((x) => x.sitterAccessId));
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

  const current = (access ?? []).filter((a) => a.state === 'active' || a.state === 'upcoming');
  const past = (access ?? []).filter((a) => a.state === 'ended' || a.state === 'revoked');

  const card = (a: SitterAccessDto) => {
    const mine = tasks.filter((t) => t.sitterAccessId === a.id);
    const open = a.state === 'active' || a.state === 'upcoming';
    return (
      <Card key={a.id} style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Text weight="semibold" style={{ flex: 1 }}>
            {a.memberName}
            {a.label ? ` · ${a.label}` : ''}
          </Text>
          <View
            style={{
              backgroundColor:
                a.state === 'active'
                  ? c.successBg
                  : a.state === 'upcoming'
                    ? c.infoBg
                    : c.surfaceMuted,
              borderRadius: radius.pill,
              paddingHorizontal: 9,
              paddingVertical: 2,
            }}
          >
            <Text variant="caption" weight="bold">
              {SITTER_STATE[a.state]}
            </Text>
          </View>
        </View>
        <Text variant="bodySm" tone="muted">
          {when(a.startsAt, h.timezone)} → {when(a.expiresAt, h.timezone)}
        </Text>
        <Text variant="bodySm" tone="muted">
          {a.petIds.length === pets.length
            ? 'All pets'
            : pets
                .filter((p) => a.petIds.includes(p.id))
                .map((p) => p.name)
                .join(', ') || 'No pets'}{' '}
          · {a.visibleSections.health ? 'sees health' : 'no health details'} ·{' '}
          {a.visibleSections.documents ? 'sees documents' : 'no documents'} · {mine.length} task
          {mine.length === 1 ? '' : 's'} ·{' '}
          {a.hasInstructions ? 'instructions written' : 'no instructions yet'}
        </Text>
        {isOwner && open ? (
          <View style={{ gap: 8 }}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Button
                  title="Instructions"
                  variant="secondary"
                  onPress={() =>
                    router.push({
                      pathname: '/sitter-instructions/[id]',
                      params: { id: a.id, name: a.memberName },
                    })
                  }
                />
              </View>
              <View style={{ flex: 1 }}>
                <Button
                  title="Add task"
                  variant="secondary"
                  onPress={() =>
                    router.push({
                      pathname: '/task/form',
                      params: { sitterAccessId: a.id, sitterMemberId: a.memberId },
                    })
                  }
                />
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Button
                  title="Change dates"
                  variant="secondary"
                  onPress={() => router.push({ pathname: '/sitter-window', params: { id: a.id } })}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Button
                  title="End access now"
                  variant="ghost"
                  loading={busy === a.id}
                  onPress={() =>
                    RNAlert.alert(
                      `End ${a.memberName}’s access now?`,
                      'They lose access to the pets, instructions and tasks right away. What they logged stays.',
                      [
                        { text: 'Keep', style: 'cancel' },
                        {
                          text: 'End access',
                          style: 'destructive',
                          onPress: async () => {
                            setBusy(a.id);
                            try {
                              await householdApi.revokeSitterAccess(a.id);
                              setNotice(`${a.memberName}’s access has ended.`);
                              await load();
                            } catch (e) {
                              setError(errorMessage(e));
                            } finally {
                              setBusy(null);
                            }
                          },
                        },
                      ],
                    )
                  }
                />
              </View>
            </View>
          </View>
        ) : null}
        {mine.map((t) => (
          <Button
            key={t.id}
            title={t.title}
            variant="ghost"
            onPress={() => router.push({ pathname: '/task/[id]', params: { id: t.id } })}
          />
        ))}
      </Card>
    );
  };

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
      <Stack.Screen options={{ title: 'Sitter Mode' }} />
      {notice ? <Alert tone="success" message={notice} /> : null}
      {error ? <Alert tone="danger" message={error} /> : null}
      <Text tone="muted">
        A sitter sees exactly what you choose — only between the dates you set. Access ends on its
        own, and you can end it early any time.
      </Text>
      {!PLANS[h.plan].features.sitterMode ? (
        <Alert tone="warning" message="Sitter Mode is part of the Family plan." />
      ) : null}
      {access === null ? <Text tone="muted">Loading…</Text> : null}
      {access && current.length === 0 ? (
        <Card style={{ gap: 6 }}>
          <Text variant="h3">No sitter set up</Text>
          <Text tone="muted">
            Invite someone as a sitter — their access window is part of the invitation — then write
            their instructions and add the tasks they should do.
          </Text>
        </Card>
      ) : null}
      {current.map(card)}
      {isOwner ? (
        <View style={{ gap: 8 }}>
          <Button title="Invite a sitter" onPress={() => router.push('/invite')} />
          {(access ?? []).length > 0 ? (
            <Button
              title="New window for an existing sitter"
              variant="secondary"
              onPress={() => router.push('/sitter-window')}
            />
          ) : null}
        </View>
      ) : null}
      {past.length > 0 ? (
        <View style={{ gap: 10 }}>
          <Text variant="h3">Past sitters</Text>
          {past.map(card)}
        </View>
      ) : null}
    </ScrollView>
  );
}
