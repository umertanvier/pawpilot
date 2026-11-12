import { useState } from 'react';
import { Modal, View } from 'react-native';
import { api, ApiError, errorMessage } from '@/lib/api';
import { radius, useColors } from '@/theme';
import { Alert } from './ui/alert';
import { Button } from './ui/button';
import { Text } from './ui/text';
import { TextField } from './ui/text-field';

/** "Confirm it's you" — password or emailed 6-digit code. Valid 10 minutes server-side. */
export function ReauthModal({
  visible,
  onDone,
  onCancel,
}: {
  visible: boolean;
  onDone: () => void;
  onCancel: () => void;
}) {
  const c = useColors();
  const [mode, setMode] = useState<'password' | 'code'>('password');
  const [value, setValue] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async (body: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await api('/auth/reauth', { body });
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onCancel}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' }}>
        <View
          style={{
            backgroundColor: c.surface,
            borderTopLeftRadius: radius.xl,
            borderTopRightRadius: radius.xl,
            padding: 20,
            paddingBottom: 40,
            gap: 14,
          }}
        >
          <Text variant="h2">Confirm it’s you</Text>
          <Text tone="muted">For your security, confirm your identity before this change.</Text>
          {error ? <Alert tone="danger" message={error} /> : null}
          {mode === 'password' ? (
            <TextField
              label="Current password"
              value={value}
              onChangeText={setValue}
              secureTextEntry
              autoComplete="current-password"
              autoFocus
            />
          ) : codeSent ? (
            <TextField
              label="6-digit code from your email"
              value={value}
              onChangeText={setValue}
              keyboardType="number-pad"
              maxLength={6}
              autoComplete="one-time-code"
              autoFocus
            />
          ) : (
            <Button
              title="Email me a code"
              variant="secondary"
              loading={busy}
              onPress={async () => setCodeSent(await send({ sendCode: true }))}
            />
          )}
          {(mode === 'password' || codeSent) && (
            <Button
              title="Confirm"
              loading={busy}
              onPress={async () => {
                if (await send(mode === 'password' ? { password: value } : { code: value })) {
                  setValue('');
                  onDone();
                }
              }}
            />
          )}
          <Button
            title={
              mode === 'password'
                ? 'I use Google or Apple — email me a code'
                : 'Use my password instead'
            }
            variant="ghost"
            onPress={() => {
              setMode(mode === 'password' ? 'code' : 'password');
              setValue('');
              setError(null);
            }}
          />
          <Button title="Cancel" variant="secondary" onPress={onCancel} />
        </View>
      </View>
    </Modal>
  );
}

export function isReauthError(e: unknown) {
  return e instanceof ApiError && e.code === 'REAUTH_REQUIRED';
}
