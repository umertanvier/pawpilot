import { ROLE_LABELS, createHouseholdSchema, deviceTimeZone } from '@pawpilot/shared';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Brand } from '@/components/brand';
import { TimezonePicker } from '@/components/timezone-picker';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { api, errorMessage } from '@/lib/api';
import { householdApi, type PendingInvitation } from '@/lib/household';
import { useAuth } from '@/lib/auth';
import { useForm } from '@/lib/use-form';

export default function Welcome() {
  const { me, refreshMe, signOut } = useAuth();
  const last = me?.fullName.split(' ').slice(-1)[0];
  const f = useForm({
    name: last ? `${last} household` : '',
    timezone: me?.timezone ?? deviceTimeZone(),
  });
  const [invites, setInvites] = useState<PendingInvitation[]>([]);
  const [inviteBusy, setInviteBusy] = useState<string | null>(null);
  const [inviteError, setInviteError] = useState<string | null>(null);
  useEffect(() => {
    householdApi
      .mine()
      .then(setInvites)
      .catch(() => {});
  }, []);
  const answer = async (i: PendingInvitation, what: 'accept' | 'decline') => {
    setInviteBusy(i.id + what);
    setInviteError(null);
    try {
      if (what === 'accept') {
        await householdApi.accept({ invitationId: i.id });
        await refreshMe();
        router.replace(i.role === 'sitter' ? '/sitter' : '/');
        return;
      }
      await householdApi.decline({ invitationId: i.id });
      setInvites((x) => x.filter((y) => y.id !== i.id));
    } catch (e) {
      setInviteError(errorMessage(e));
    } finally {
      setInviteBusy(null);
    }
  };
  return (
    <Screen>
      <Brand />
      <Text tone="primary" weight="semibold">
        Step 1 of 6 · Your account is ready
      </Text>
      <Text variant="h1">
        {me?.fullName ? `Welcome, ${me.fullName.split(' ')[0]}.` : 'Welcome.'}{' '}
        {invites.length ? 'You’re invited.' : 'Let’s set up your household.'}
      </Text>
      {invites.length ? (
        <View style={{ gap: 10 }}>
          {inviteError ? <Alert tone="danger" message={inviteError} /> : null}
          {invites.map((i) => (
            <Card key={i.id} style={{ gap: 10 }}>
              <Text>
                <Text weight="semibold">{i.inviterName ?? 'Someone'}</Text> invited you to join{' '}
                <Text weight="semibold">{i.householdName}</Text> as a{' '}
                {ROLE_LABELS[i.role].toLowerCase()}.
              </Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Button
                    title="Accept"
                    loading={inviteBusy === i.id + 'accept'}
                    onPress={() => answer(i, 'accept')}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Button
                    title="Decline"
                    variant="secondary"
                    loading={inviteBusy === i.id + 'decline'}
                    onPress={() => answer(i, 'decline')}
                  />
                </View>
              </View>
            </Card>
          ))}
          <Button
            title="Have an invitation link? Paste it"
            variant="ghost"
            onPress={() => router.push('/invitations')}
          />
          <Text tone="muted">Or, if you’d rather run your own household:</Text>
        </View>
      ) : (
        <Button
          title="Have an invitation link? Paste it"
          variant="ghost"
          onPress={() => router.push('/invitations')}
        />
      )}
      <Text tone="muted">
        A household is the private space for your pets, records and the people who help care for
        them. Only people you invite can see inside.
      </Text>
      <Card>
        {f.formError ? <Alert tone="danger" message={f.formError} /> : null}
        <TextField
          label="Household name"
          value={f.values.name}
          onChangeText={(t) => f.set('name', t)}
          error={f.errors.name}
          maxLength={80}
        />
        <TimezonePicker value={f.values.timezone} onChange={(tz) => f.set('timezone', tz)} />
        <Button
          title="Create household"
          loading={f.pending}
          onPress={async () => {
            if (await f.submit(createHouseholdSchema, (i) => api('/households', { body: i })))
              await refreshMe();
          }}
        />
      </Card>
      <Button title="Sign out" variant="ghost" onPress={signOut} />
    </Screen>
  );
}
