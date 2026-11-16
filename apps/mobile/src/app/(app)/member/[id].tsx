import {
  EDITABLE_PERMISSIONS,
  PERMISSION_LABEL,
  ROLE_LABELS,
  ROLE_TEMPLATES,
  normalizePermissions,
  type MemberDto,
  type PermissionFlags,
  type PetDto,
} from '@pawpilot/shared';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert as RNAlert, ScrollView, View } from 'react-native';
import { RolePill, SITTER_STATE, when } from '@/components/household-ui';
import { ReauthModal, isReauthError } from '@/components/reauth-modal';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { householdApi } from '@/lib/household';
import { petsApi } from '@/lib/pets';
import { useColors } from '@/theme';

export default function MemberScreen() {
  const c = useColors();
  const { me, refreshMe } = useAuth();
  const h = me!.households[0]!;
  const isOwner = h.role === 'owner';
  const { id } = useLocalSearchParams<{ id: string }>();
  const [member, setMember] = useState<MemberDto | null>(null);
  const [pets, setPets] = useState<PetDto[]>([]);
  const [flags, setFlags] = useState<Record<string, PermissionFlags>>({});
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [reauth, setReauth] = useState(false);

  const load = useCallback(async () => {
    try {
      const [members, p] = await Promise.all([householdApi.members(h.id), petsApi.list()]);
      const m = members.find((x) => x.id === id) ?? null;
      setMember(m);
      setPets(p);
      if (m) {
        const next: Record<string, PermissionFlags> = {};
        for (const pet of p) {
          const existing = m.pets.find((x) => x.petId === pet.id);
          next[pet.id] = normalizePermissions(existing?.permissions ?? {});
        }
        setFlags(next);
        setDirty(false);
      }
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [h.id, id]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function run(key: string, fn: () => Promise<unknown>, done: string, after?: () => void) {
    setBusy(key);
    setError(null);
    try {
      await fn();
      setNotice(done);
      if (after) after();
      else await load();
    } catch (e) {
      if (isReauthError(e)) setReauth(true);
      else setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  if (!member)
    return (
      <View style={{ flex: 1, padding: 16, backgroundColor: c.bg }}>
        <Stack.Screen options={{ title: 'Member' }} />
        {error ? <Alert tone="danger" message={error} /> : <Text tone="muted">Loading…</Text>}
      </View>
    );

  const canEdit = isOwner && member.role !== 'owner' && member.role !== 'sitter';
  const transfer = () =>
    run(
      'transfer',
      () => householdApi.transferOwnership(h.id, member.id),
      `${member.name} is now the owner.`,
      async () => {
        await refreshMe();
        router.back();
      },
    );

  return (
    <ScrollView
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 16 }}
      contentInsetAdjustmentBehavior="automatic"
    >
      <Stack.Screen options={{ title: member.name }} />
      {notice ? <Alert tone="success" message={notice} /> : null}
      {error ? <Alert tone="danger" message={error} /> : null}
      <View style={{ gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text variant="h1">{member.name}</Text>
          <RolePill role={member.role} />
        </View>
        {member.email ? <Text tone="muted">{member.email}</Text> : null}
        <Text tone="muted">
          Joined{' '}
          {new Date(member.joinedAt).toLocaleDateString('en-US', {
            month: 'long',
            day: 'numeric',
            year: 'numeric',
          })}
        </Text>
        {member.sitterAccess.map((a) => (
          <Text key={a.id} tone="muted">
            {SITTER_STATE[a.state]}: {when(a.startsAt, h.timezone)} →{' '}
            {when(a.expiresAt, h.timezone)}
          </Text>
        ))}
      </View>

      {canEdit ? (
        <Card style={{ gap: 10 }}>
          <Text variant="h3">Role</Text>
          <Text tone="muted">
            {member.role === 'family'
              ? 'Family members can add and edit records and see everything for their pets.'
              : 'Caregivers can see what they need and log care, but not change records.'}
          </Text>
          <Button
            title={`Make ${member.role === 'family' ? 'caregiver' : 'family member'}`}
            variant="secondary"
            loading={busy === 'role'}
            onPress={() =>
              run(
                'role',
                () =>
                  householdApi.changeRole(
                    h.id,
                    member.id,
                    member.role === 'family' ? 'caregiver' : 'family',
                  ),
                `${member.name} is now a ${ROLE_LABELS[member.role === 'family' ? 'caregiver' : 'family'].toLowerCase()}. Permissions were reset to that role’s defaults.`,
              )
            }
          />
        </Card>
      ) : null}

      {canEdit ? (
        <Card style={{ gap: 12 }}>
          <Text variant="h3">What {member.name.split(' ')[0]} can do</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button
              title="Family template"
              variant="ghost"
              onPress={() => {
                setFlags(Object.fromEntries(pets.map((p) => [p.id, { ...ROLE_TEMPLATES.family }])));
                setDirty(true);
              }}
            />
            <Button
              title="Caregiver template"
              variant="ghost"
              onPress={() => {
                setFlags(
                  Object.fromEntries(pets.map((p) => [p.id, { ...ROLE_TEMPLATES.caregiver }])),
                );
                setDirty(true);
              }}
            />
          </View>
          {pets.map((pet) => (
            <View key={pet.id} style={{ gap: 2 }}>
              <Text weight="semibold">{pet.name}</Text>
              {EDITABLE_PERMISSIONS.map((perm) => (
                <Checkbox
                  key={perm}
                  label={PERMISSION_LABEL[perm]}
                  checked={flags[pet.id]?.[perm] ?? false}
                  onChange={(v) => {
                    setFlags((f) => {
                      const next = { ...normalizePermissions(f[pet.id] ?? {}), [perm]: v };
                      if (perm === 'view' && !v)
                        for (const k of Object.keys(next) as (keyof PermissionFlags)[])
                          next[k] = false;
                      return { ...f, [pet.id]: normalizePermissions(next) };
                    });
                    setDirty(true);
                  }}
                />
              ))}
            </View>
          ))}
          <Button
            title="Save permissions"
            disabled={!dirty}
            loading={busy === 'perms'}
            onPress={() =>
              run(
                'perms',
                () =>
                  householdApi.setPermissions(
                    h.id,
                    member.id,
                    pets.map((p) => ({ petId: p.id, permissions: flags[p.id] })),
                  ),
                'Permissions were saved. They apply right away.',
              )
            }
          />
        </Card>
      ) : null}

      {isOwner && member.role === 'family' ? (
        <Card style={{ gap: 10 }}>
          <Text variant="h3">Make {member.name.split(' ')[0]} the owner</Text>
          <Text tone="muted">
            They’ll run the household, including who has access and the subscription. You become a
            family member with full access. Only the new owner can undo this.
          </Text>
          <TextField
            label="Type TRANSFER to confirm"
            value={typed}
            onChangeText={setTyped}
            autoCapitalize="characters"
            autoCorrect={false}
          />
          <Button
            title="Transfer ownership"
            variant="danger"
            disabled={typed.trim().toLowerCase() !== 'transfer'}
            loading={busy === 'transfer'}
            onPress={transfer}
          />
        </Card>
      ) : null}

      {isOwner && member.role === 'sitter' ? (
        <Button
          title="Manage sitter access"
          variant="secondary"
          onPress={() => router.push('/sitter-access')}
        />
      ) : null}

      {(isOwner || member.isYou) && member.role !== 'owner' ? (
        <Button
          title={member.isYou ? 'Leave household' : 'Remove from household'}
          variant="danger"
          loading={busy === 'remove'}
          onPress={() =>
            RNAlert.alert(
              member.isYou ? 'Leave this household?' : `Remove ${member.name}?`,
              member.isYou
                ? 'You’ll lose access to the pets, records and tasks here right away.'
                : 'Their access ends right away, on every device. Nothing they added is deleted.',
              [
                { text: 'Keep', style: 'cancel' },
                {
                  text: member.isYou ? 'Leave' : 'Remove',
                  style: 'destructive',
                  onPress: () =>
                    run(
                      'remove',
                      () => householdApi.removeMember(h.id, member.id),
                      member.isYou
                        ? 'You left the household.'
                        : `${member.name} no longer has access.`,
                      async () => {
                        await refreshMe();
                        if (member.isYou) router.replace('/');
                        else router.back();
                      },
                    ),
                },
              ],
            )
          }
        />
      ) : null}
      <ReauthModal
        visible={reauth}
        onDone={() => {
          setReauth(false);
          void transfer();
        }}
        onCancel={() => setReauth(false)}
      />
    </ScrollView>
  );
}
