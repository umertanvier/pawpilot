import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/plus-jakarta-sans';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { useColorScheme } from 'react-native';
import { palette } from '@pawpilot/design-tokens';
import { AuthProvider, useAuth } from '@/lib/auth';
import { captureInitialRoute, rememberRoute, takePendingRoute } from '@/lib/pending-route';

SplashScreen.preventAutoHideAsync();
captureInitialRoute(() => Linking.getInitialURL());

function RootNavigator() {
  const { status, me } = useAuth();
  const signedIn = status === 'signedIn';
  const hasHousehold = Boolean(me?.households.length);
  const url = Linking.useLinkingURL();
  const ready = signedIn && hasHousehold;

  const router = useRouter();
  const sitter = me?.households[0]?.role === 'sitter';

  // A link that arrives before the app is ready would be lost to the sign-in guard; keep it,
  // then open it once the account and household have loaded (sitters stay in sitter mode).
  useEffect(() => {
    if (!ready) rememberRoute(url);
  }, [url, ready]);
  useEffect(() => {
    if (!ready) return;
    const next = takePendingRoute();
    if (next && !sitter) setTimeout(() => router.replace(next as never), 0);
  }, [ready, sitter, router]);

  useEffect(() => {
    if (status !== 'loading') SplashScreen.hideAsync();
  }, [status]);

  return (
    <Stack screenOptions={{ headerShown: false }}>
      {/* Anchor: shown while loading, or if the account couldn't be loaded. */}
      <Stack.Screen name="index" />
      <Stack.Protected guard={status === 'signedOut'}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && me !== null && !hasHousehold}>
        <Stack.Screen name="welcome" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && hasHousehold}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const scheme = useColorScheme();
  const [fontsLoaded] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });
  if (!fontsLoaded) return null;
  const p = scheme === 'dark' ? palette.dark : palette.light;
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  return (
    <ThemeProvider
      value={{
        ...base,
        colors: {
          ...base.colors,
          background: p.bg,
          card: p.bg,
          text: p.text,
          primary: p.primary,
          border: p.border,
        },
      }}
    >
      <AuthProvider>
        <RootNavigator />
      </AuthProvider>
    </ThemeProvider>
  );
}
