import { PASSWORD_STRENGTH_LABEL, changePasswordSchema, passwordStrength } from '@pawpilot/shared';
import { useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { api, ApiError, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { useForm } from '@/lib/use-form';

/**
 * Password changes go straight to Supabase Auth, which enforces "secure password change":
 * if the sign-in isn't recent, it emails a one-time code that must accompany the change.
 */
export default function Security() {
  const { me, signOut } = useAuth();
  const f = useForm({ newPassword: '', confirmPassword: '' });
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [needsCode, setNeedsCode] = useState(false);
  const [code, setCode] = useState('');
  const [busyAll, setBusyAll] = useState(false);

  const changePassword = async () => {
    setMsg(null);
    await f.submit(changePasswordSchema, async (input) => {
      const { error } = await supabase!.auth.updateUser(
        needsCode
          ? { password: input.newPassword, nonce: code.trim() }
          : { password: input.newPassword },
      );
      if (error) {
        if (error.code === 'reauthentication_needed') {
          await supabase!.auth.reauthenticate();
          setNeedsCode(true);
          throw new ApiError(
            'REAUTH_REQUIRED',
            'For your security we emailed you a 6-digit code. Enter it below, then tap Change password again.',
          );
        }
        if (error.code === 'reauthentication_not_valid')
          throw new ApiError('UNAUTHENTICATED', 'That code is not correct or has expired.');
        if (error.code === 'same_password')
          throw new ApiError('VALIDATION_FAILED', '', {
            newPassword: 'Please choose a different password from your current one.',
          });
        throw new ApiError('VALIDATION_FAILED', '', {
          newPassword: 'Please choose a stronger password.',
        });
      }
      setNeedsCode(false);
      setCode('');
      f.set('newPassword', '');
      f.set('confirmPassword', '');
      setMsg({ tone: 'success', text: 'Your password was changed.' });
      return true;
    });
  };

  return (
    <Screen edges="none">
      {msg ? <Alert tone={msg.tone} message={msg.text} /> : null}
      <Card>
        <Text variant="h3">Change password</Text>
        {f.formError ? <Alert tone={needsCode ? 'info' : 'danger'} message={f.formError} /> : null}
        <TextField
          label="New password"
          value={f.values.newPassword}
          onChangeText={(t) => f.set('newPassword', t)}
          secureTextEntry
          autoComplete="new-password"
          error={f.errors.newPassword}
          hint={
            f.values.newPassword
              ? `Strength: ${PASSWORD_STRENGTH_LABEL[passwordStrength(f.values.newPassword)]}`
              : 'At least 10 characters.'
          }
        />
        <TextField
          label="Confirm new password"
          value={f.values.confirmPassword}
          onChangeText={(t) => f.set('confirmPassword', t)}
          secureTextEntry
          autoComplete="new-password"
          error={f.errors.confirmPassword}
        />
        {needsCode ? (
          <TextField
            label="6-digit code from your email"
            value={code}
            onChangeText={setCode}
            keyboardType="number-pad"
            maxLength={6}
            autoComplete="one-time-code"
          />
        ) : null}
        <Button title="Change password" loading={f.pending} onPress={changePassword} />
      </Card>
      <Card>
        <Text variant="h3">Email</Text>
        <Text tone="muted">
          You sign in as {me?.email}. To change your email, use Settings on the PawPilot website —
          we confirm changes from both addresses.
        </Text>
      </Card>
      <Card>
        <Text variant="h3">Signed-in devices</Text>
        <Text tone="muted">
          Lost a phone or used a shared device? Sign out everywhere, including this phone.
        </Text>
        <Button
          title="Sign out of all devices"
          variant="secondary"
          loading={busyAll}
          onPress={async () => {
            setBusyAll(true);
            try {
              await api('/auth/signout-all', { body: {} });
            } catch (e) {
              setMsg({ tone: 'danger', text: errorMessage(e) });
              setBusyAll(false);
              return;
            }
            await signOut();
          }}
        />
      </Card>
    </Screen>
  );
}
