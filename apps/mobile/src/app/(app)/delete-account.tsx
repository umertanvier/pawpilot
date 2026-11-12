import { useState } from 'react';
import { View } from 'react-native';
import { ReauthModal, isReauthError } from '@/components/reauth-modal';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';

export default function DeleteAccount() {
  const { me, signOut } = useAuth();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [askReauth, setAskReauth] = useState(false);
  const owned = me?.households.filter((h) => h.role === 'owner') ?? [];

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      await api('/me/deletion', {
        body: {
          confirmText: typed,
          householdActions: owned.map((h) => ({ householdId: h.id, action: 'delete' })),
        },
      });
      await signOut();
    } catch (e) {
      if (isReauthError(e)) setAskReauth(true);
      else setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen edges="none">
      <ReauthModal
        visible={askReauth}
        onCancel={() => setAskReauth(false)}
        onDone={() => {
          setAskReauth(false);
          void run();
        }}
      />
      <Card>
        <Text variant="h3">What happens</Text>
        <View style={{ gap: 6 }}>
          <Text>• You’ll be signed out on every device right away.</Text>
          <Text>
            • After 7 days, your profile
            {owned.length
              ? ` and the household “${owned.map((h) => h.name).join('”, “')}”`
              : ''}{' '}
            and everything in it are permanently deleted.
          </Text>
          <Text>• Changed your mind? Sign back in within 7 days and choose “Keep my account”.</Text>
          <Text>
            • If you pay through the App Store or Google Play, cancel the subscription there too.
          </Text>
        </View>
      </Card>
      <Card>
        {error ? <Alert tone="danger" message={error} /> : null}
        <TextField
          label="Type DELETE to confirm"
          value={typed}
          onChangeText={setTyped}
          autoCapitalize="characters"
          autoCorrect={false}
        />
        <Button
          title="Delete my account"
          variant="danger"
          disabled={typed !== 'DELETE'}
          loading={busy}
          onPress={run}
        />
      </Card>
    </Screen>
  );
}
