import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { api, errorMessage } from '@/lib/api';

export default function CheckEmail() {
  const { email } = useLocalSearchParams<{ email?: string }>();
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState<string | null>(null);
  return (
    <Screen>
      <Card>
        <Text variant="h1">Check your email</Text>
        <Text tone="muted">
          We sent a link to {email ?? 'your inbox'}. Open it to verify your address, then come back
          and sign in. Check spam if it doesn’t arrive in a minute.
        </Text>
        {error ? <Alert tone="danger" message={error} /> : null}
        {email ? (
          <Button
            title={state === 'sent' ? 'Link sent again' : 'Send the link again'}
            variant="secondary"
            loading={state === 'sending'}
            disabled={state === 'sent'}
            onPress={async () => {
              setState('sending');
              try {
                await api('/auth/resend-verification', { body: { email } });
                setState('sent');
              } catch (e) {
                setState('idle');
                setError(errorMessage(e));
              }
            }}
          />
        ) : null}
        <Button title="Go to sign in" onPress={() => router.replace('/sign-in')} />
      </Card>
    </Screen>
  );
}
