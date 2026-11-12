import { Stack } from 'expo-router';
import { fonts, useColors } from '@/theme';

export default function AppLayout() {
  const c = useColors();
  return (
    <Stack
      screenOptions={{
        headerTintColor: c.primaryStrong,
        headerStyle: { backgroundColor: c.bg },
        headerTitleStyle: { fontFamily: fonts.bold, color: c.text },
        headerShadowVisible: false,
        headerBackButtonDisplayMode: 'minimal',
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="profile" options={{ title: 'Profile' }} />
      <Stack.Screen name="privacy" options={{ title: 'Privacy' }} />
      <Stack.Screen name="security" options={{ title: 'Sign-in and security' }} />
      <Stack.Screen name="plan" options={{ title: 'Plan' }} />
      <Stack.Screen name="help" options={{ title: 'Help and support' }} />
      <Stack.Screen name="delete-account" options={{ title: 'Delete account' }} />
    </Stack>
  );
}
