import { ROLE_DESCRIPTION, ROLE_LABELS, type InvitationPreviewDto } from '@pawpilot/shared';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { when } from '@/components/household-ui';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { tokenFromLink } from '@/lib/deep-links';
import { householdApi, type PendingInvitation } from '@/lib/household';

/** Invitations waiting for you, plus a place to paste a link you were sent. */
export default function InvitationsScreen() {
  const { me, refreshMe } = useAuth();
  const params = useLocalSearchParams<{ token?: string }>();
  const [pending, setPending] = useState<PendingInvitation[] | null>(null);
  const [link, setLink] = useState(params.token ?? '');
  const [preview, setPreview] = useState<InvitationPreviewDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const tz = me?.timezone ?? 'America/New_York';

  const load = useCallback(async () => {
    try {
      setPending(await householdApi.mine());
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      void load();
      if (params.token) void lookUp(params.token);
      // eslint-disable-next-line react-hooks/exhaustive-deps -- run once per focus
    }, [load, params.token]),
  );

  async function lookUp(text: string) {
    const token = tokenFromLink(text);
    if (!token) {
      setError('That doesn’t look like a PawPilot invitation link.');
      return;
    }
    setBusy('lookup');
    setError(null);
    try {
      setPreview(await householdApi.preview(token));
      setLink(token);
    } catch (e) {
      setError(errorMessage(e));
      setPreview(null);
    } finally {
      setBusy(null);
    }
  }

  async function act(
    body: { token?: string; invitationId?: string },
    what: 'accept' | 'decline',
    role: string,
  ) {
    setBusy(`${what}-${body.token ?? body.invitationId}`);
    setError(null);
    try {
      if (what === 'accept') {
        await householdApi.accept(body);
        await refreshMe();
        router.replace(role === 'sitter' ? '/sitter' : '/');
        return;
      }
      await householdApi.decline(body);
      setPreview(null);
      await load();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen edges="none">
      <Stack.Screen options={{ title: 'Invitations' }} />
      {error ? <Alert tone="danger" message={error} /> : null}
      {pending === null ? <Text tone="muted">Loading…</Text> : null}
      {pending && pending.length === 0 && !preview ? (
        <Text tone="muted">Nothing waiting for you right now.</Text>
      ) : null}
      {pending?.map((i) => (
        <Card key={i.id} style={{ gap: 10 }}>
          <Text>
            <Text weight="semibold">{i.inviterName ?? 'Someone'}</Text> invited you to join{' '}
            <Text weight="semibold">{i.householdName}</Text> as a{' '}
            {ROLE_LABELS[i.role].toLowerCase()}.
          </Text>
          <Text variant="bodySm" tone="muted">
            {ROLE_DESCRIPTION[i.role]} Reply by {when(i.expiresAt, tz)}.
          </Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Button
                title="Accept"
                loading={busy === `accept-${i.id}`}
                onPress={() => act({ invitationId: i.id }, 'accept', i.role)}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Button
                title="Decline"
                variant="secondary"
                loading={busy === `decline-${i.id}`}
                onPress={() => act({ invitationId: i.id }, 'decline', i.role)}
              />
            </View>
          </View>
        </Card>
      ))}

      <Card style={{ gap: 10 }}>
        <Text variant="h3">Have an invitation link?</Text>
        <Text tone="muted">
          Paste the link from the email or message you were sent. It must have been sent to{' '}
          {me?.email}.
        </Text>
        <TextField
          label="Invitation link"
          value={link}
          onChangeText={setLink}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="https://…/invite/…"
        />
        <Button
          title="Look it up"
          variant="secondary"
          loading={busy === 'lookup'}
          onPress={() => lookUp(link)}
        />
      </Card>

      {preview ? (
        <Card style={{ gap: 10 }}>
          <Text variant="h3">
            {preview.inviterName ? `${preview.inviterName} invited you` : 'You’re invited'} to help
            care for {preview.petNames.join(', ') || 'the pets'} in {preview.householdName}
          </Text>
          <Text>
            As a <Text weight="semibold">{ROLE_LABELS[preview.role].toLowerCase()}</Text> —{' '}
            {ROLE_DESCRIPTION[preview.role]}
          </Text>
          {preview.sitterStartsAt && preview.sitterExpiresAt ? (
            <Text tone="muted">
              {when(preview.sitterStartsAt, tz)} → {when(preview.sitterExpiresAt, tz)}
            </Text>
          ) : null}
          {preview.message ? <Text tone="muted">“{preview.message}”</Text> : null}
          {preview.status !== 'pending' ? (
            <Alert
              tone="info"
              message={
                {
                  accepted: 'This invitation has already been used.',
                  expired: 'This invitation has expired. Ask for a new one.',
                  revoked: 'This invitation was cancelled.',
                  declined: 'This invitation was declined.',
                  pending: '',
                }[preview.status]
              }
            />
          ) : preview.emailMatches === false ? (
            <Alert
              tone="warning"
              title="Sent to a different email"
              message={`You’re signed in as ${me?.email}. Sign in with the address it was sent to, or ask for a new invitation to this one.`}
            />
          ) : (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Button
                  title={`Accept and join`}
                  loading={busy === `accept-${tokenFromLink(link)}`}
                  onPress={() => act({ token: tokenFromLink(link)! }, 'accept', preview.role)}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Button
                  title="No thanks"
                  variant="secondary"
                  loading={busy === `decline-${tokenFromLink(link)}`}
                  onPress={() => act({ token: tokenFromLink(link)! }, 'decline', preview.role)}
                />
              </View>
            </View>
          )}
        </Card>
      ) : null}
    </Screen>
  );
}
