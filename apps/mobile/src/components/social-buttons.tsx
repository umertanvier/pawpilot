import * as AppleAuthentication from 'expo-apple-authentication';
import { useState } from 'react';
import { View } from 'react-native';
import { signInWithApple, signInWithGoogle, socialProviders } from '@/lib/social-auth';
import { radius, useColors } from '@/theme';
import { Alert } from './ui/alert';
import { Button } from './ui/button';
import { Text } from './ui/text';

/** Only rendered for providers that are configured — no dead buttons. */
export function SocialButtons() {
  const c = useColors();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!socialProviders.apple && !socialProviders.google) return null;
  const run = async (fn: () => Promise<unknown>) => {
    setError(null);
    setBusy(true);
    try {
      await fn();
    } catch {
      setError('We couldn’t finish signing you in. Please try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: 12 }}>
      {error ? <Alert tone="danger" message={error} /> : null}
      {socialProviders.apple && (
        <AppleAuthentication.AppleAuthenticationButton
          buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
          buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
          cornerRadius={radius.pill}
          style={{ height: 48 }}
          onPress={() => run(signInWithApple)}
        />
      )}
      {socialProviders.google && (
        <Button
          title="Continue with Google"
          variant="secondary"
          loading={busy}
          onPress={() => run(signInWithGoogle)}
        />
      )}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1, height: 1, backgroundColor: c.border }} />
        <Text variant="bodySm" tone="muted">
          or use email
        </Text>
        <View style={{ flex: 1, height: 1, backgroundColor: c.border }} />
      </View>
    </View>
  );
}
