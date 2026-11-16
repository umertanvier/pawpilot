import {
  PLANS,
  ROLE_LABELS,
  normalizePermissions,
  type InvitationDto,
  type MemberDto,
} from '@pawpilot/shared';
import { router, Stack, useFocusEffect } from 'expo-router';
import { Activity, ClipboardList, FileText, Mail, Moon } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Alert as RNAlert, Pressable, RefreshControl, ScrollView, Share, View } from 'react-native';
import { RolePill } from '@/components/household-ui';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ListRow } from '@/components/ui/list-row';
import { Text } from '@/components/ui/text';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { householdApi } from '@/lib/household';
import { useColors } from '@/theme';

function summarize(p: MemberDto['pets'][number]['permissions']) {
  const f = normalizePermissions(p);
  if (!f.view) return 'hidden';
  const parts = [f.edit_records ? 'edits records' : f.view_health ? 'sees health' : 'profile only'];
  if (f.complete_tasks) parts.push('logs care');
  if (f.view_documents) parts.push('sees documents');
  return parts.join(', ');
}

export default function FamilyScreen() {
  const c = useColors();
  const { me } = useAuth();
  const h = me!.households[0]!;
  const isOwner = h.role === 'owner';
  const plan = PLANS[h.plan];
  const [members, setMembers] = useState<MemberDto[] | null>(null);
  const [invitations, setInvitations] = useState<InvitationDto[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [m, i] = await Promise.all([
        householdApi.members(h.id),
        isOwner ? householdApi.invitations(h.id) : Promise.resolve([]),
      ]);
      setMembers(m);
      setInvitations(i);
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [h.id, isOwner]);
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

  const pending = invitations.filter((i) => i.status === 'pending');
  const seats = (members?.length ?? 1) + pending.length;
  const ic = c.primaryStrong;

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
      <Stack.Screen options={{ title: 'Family & Caregivers' }} />
      {notice ? <Alert tone="success" message={notice} /> : null}
      {error ? <Alert tone="danger" message={error} /> : null}

      <Card style={{ gap: 0, paddingVertical: 6 }}>
        <ListRow
          icon={<ClipboardList size={20} color={ic} />}
          tile={c.tilePeach}
          title="Care tasks"
          subtitle="Who does what, and when"
          onPress={() => router.push('/tasks')}
        />
        <ListRow
          icon={<Moon size={20} color={ic} />}
          tile={c.tileSky}
          title="Sitter Mode"
          subtitle="Time-limited access for a pet sitter"
          onPress={() => router.push('/sitter-access')}
        />
        {h.role !== 'caregiver' ? (
          <ListRow
            icon={<FileText size={20} color={ic} />}
            tile={c.tileLavender}
            title="Handover reports"
            subtitle="Everything a helper needs, shareable"
            onPress={() => router.push('/handover')}
          />
        ) : null}
        <ListRow
          icon={<Activity size={20} color={ic} />}
          tile={c.tileMint}
          title="Activity"
          subtitle="Who did what, and when"
          onPress={() => router.push('/activity')}
        />
      </Card>

      <View style={{ gap: 10 }}>
        <View
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
        >
          <Text variant="h2">People</Text>
          {isOwner ? (
            <Button title="Invite" variant="ghost" onPress={() => router.push('/invite')} />
          ) : null}
        </View>
        {isOwner ? (
          <Text variant="bodySm" tone="muted">
            {seats} of {plan.limits.maxMembers} {plan.limits.maxMembers === 1 ? 'seat' : 'seats'}{' '}
            used on the {plan.name} plan.
          </Text>
        ) : null}
        {members === null ? (
          <Text tone="muted">Loading…</Text>
        ) : (
          members.map((m) => (
            <Pressable
              key={m.id}
              accessibilityRole="button"
              accessibilityLabel={`${m.name}, ${ROLE_LABELS[m.role]}`}
              onPress={() => router.push({ pathname: '/member/[id]', params: { id: m.id } })}
              disabled={!(isOwner || m.isYou) || m.role === 'owner'}
            >
              <Card style={{ gap: 4 }}>
                <View
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}
                >
                  <Text weight="semibold">
                    {m.name}
                    {m.isYou ? ' (you)' : ''}
                  </Text>
                  <RolePill role={m.role} />
                </View>
                {m.email ? (
                  <Text variant="bodySm" tone="muted">
                    {m.email}
                  </Text>
                ) : null}
                <Text variant="bodySm" tone="muted">
                  {m.role === 'owner'
                    ? 'Full access to every pet.'
                    : m.pets.length === 0
                      ? 'No pets yet.'
                      : m.pets.map((p) => `${p.petName}: ${summarize(p.permissions)}`).join(' · ')}
                </Text>
              </Card>
            </Pressable>
          ))
        )}
        {members && members.length === 1 && isOwner ? (
          <Text tone="muted">
            Invite a partner, a family member, a dog walker or a sitter. Each person gets only the
            access you choose.
            {plan.limits.maxMembers <= 1
              ? ' The Free plan has one seat; Plus adds a second person and Family up to 8.'
              : ''}
          </Text>
        ) : null}
        {isOwner && seats >= plan.limits.maxMembers ? (
          <Button title="See plans" variant="secondary" onPress={() => router.push('/plan')} />
        ) : null}
      </View>

      {isOwner ? (
        <View style={{ gap: 10 }}>
          <Text variant="h2">Invitations</Text>
          {pending.length === 0 ? <Text tone="muted">Nothing waiting for a reply.</Text> : null}
          {pending.map((i) => (
            <Card key={i.id} style={{ gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Mail size={18} color={c.textMuted} />
                <Text weight="semibold" style={{ flex: 1 }}>
                  {i.email}
                </Text>
                <RolePill role={i.role} />
              </View>
              <Text variant="bodySm" tone="muted">
                Expires{' '}
                {new Date(i.expiresAt).toLocaleDateString('en-US', {
                  month: 'short',
                  day: 'numeric',
                })}
                {i.resentCount ? ` · resent ${i.resentCount}×` : ''}
              </Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Button
                    title="Resend"
                    variant="secondary"
                    loading={busy === `resend-${i.id}`}
                    onPress={() =>
                      run(
                        `resend-${i.id}`,
                        async () => {
                          const r = await householdApi.resend(h.id, i.id);
                          if (r.link)
                            await Share.share({
                              message: `You're invited to help care for pets in ${h.name} on PawPilot: ${r.link}`,
                            }).catch(() => {});
                        },
                        'A fresh invitation was sent. The old link no longer works.',
                      )
                    }
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Button
                    title="Cancel"
                    variant="ghost"
                    loading={busy === `revoke-${i.id}`}
                    onPress={() =>
                      RNAlert.alert(
                        'Cancel this invitation?',
                        'The link stops working right away.',
                        [
                          { text: 'Keep it', style: 'cancel' },
                          {
                            text: 'Cancel invitation',
                            style: 'destructive',
                            onPress: () =>
                              run(
                                `revoke-${i.id}`,
                                () => householdApi.revokeInvitation(h.id, i.id),
                                'The invitation was cancelled.',
                              ),
                          },
                        ],
                      )
                    }
                  />
                </View>
              </View>
            </Card>
          ))}
          <Button title="Invite someone" onPress={() => router.push('/invite')} />
        </View>
      ) : null}
    </ScrollView>
  );
}
