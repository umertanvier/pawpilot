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
      <Stack.Screen name="pet/new" options={{ title: 'Add a pet' }} />
      <Stack.Screen name="pet/[id]/index" options={{ title: '' }} />
      <Stack.Screen name="pet/[id]/edit" options={{ title: 'Edit pet' }} />
      <Stack.Screen name="contacts" options={{ title: 'Vets and contacts' }} />
      <Stack.Screen name="contact" options={{ title: 'Contact', presentation: 'modal' }} />
      <Stack.Screen
        name="add-document"
        options={{ title: 'Add documents', presentation: 'modal' }}
      />
      <Stack.Screen name="scan" options={{ title: 'Scan pages' }} />
      <Stack.Screen name="document/[id]/index" options={{ title: '' }} />
      <Stack.Screen name="document/[id]/review" options={{ title: 'Review' }} />
      <Stack.Screen name="document/[id]/compare/[dupId]" options={{ title: 'Compare' }} />
      <Stack.Screen name="document-history" options={{ title: 'Upload history' }} />
    </Stack>
  );
}
