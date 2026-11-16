import { Redirect } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { isConfigured } from '@/lib/env';
import { useAuth } from '@/lib/auth';
import { useColors } from '@/theme';

/** Entry point: routes to sign-in, welcome or home; shows loading and error states. */
export default function Index() {
  const { status, me, meError, refreshMe, signOut } = useAuth();
  const c = useColors();

  if (!isConfigured) {
    return (
      <Screen>
        <Text variant="h1">PawPilot</Text>
        <Alert
          tone="warning"
          title="Not set up yet"
          message="This build doesn’t have its server settings. Add EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY, then restart."
        />
      </Screen>
    );
  }
  if (status === 'signedOut') return <Redirect href="/sign-in" />;
  if (status === 'signedIn' && me)
    return (
      <Redirect
        href={
          me.households.length
            ? me.households[0]!.role === 'sitter'
              ? '/sitter'
              : '/(app)/(tabs)'
            : '/welcome'
        }
      />
    );
  if (status === 'signedIn' && meError) {
    return (
      <Screen>
        <Alert tone="danger" title="We couldn’t load your account" message={meError} />
        <Button title="Try again" onPress={refreshMe} />
        <Button title="Sign out" variant="secondary" onPress={signOut} />
      </Screen>
    );
  }
  return (
    <View
      style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: c.bg }}
      accessibilityLabel="Loading"
    >
      <ActivityIndicator color={c.primary} size="large" />
    </View>
  );
}
