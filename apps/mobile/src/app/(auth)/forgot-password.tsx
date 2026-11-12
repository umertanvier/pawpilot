import { forgotPasswordSchema } from '@pawpilot/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { api } from '@/lib/api';
import { useForm } from '@/lib/use-form';

export default function ForgotPassword() {
  const f = useForm({ email: '' });
  const [done, setDone] = useState(false);
  return (
    <Screen>
      <Card>
        <Text variant="h1">Reset your password</Text>
        {done ? (
          <Alert
            tone="success"
            title="Check your email"
            message="If there’s an account for that address, we’ve sent a link to reset your password. Open it to choose a new password."
          />
        ) : (
          <>
            <Text tone="muted">Enter your account email and we’ll send you a link.</Text>
            {f.formError ? <Alert tone="danger" message={f.formError} /> : null}
            <TextField
              label="Email"
              value={f.values.email}
              onChangeText={(t) => f.set('email', t)}
              error={f.errors.email}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
            />
            <Button
              title="Email me a reset link"
              loading={f.pending}
              onPress={async () => {
                if (
                  await f.submit(forgotPasswordSchema, (i) =>
                    api('/auth/password/forgot', { body: i }),
                  )
                )
                  setDone(true);
              }}
            />
          </>
        )}
        <Button title="Back to sign in" variant="ghost" onPress={() => router.back()} />
      </Card>
    </Screen>
  );
}
