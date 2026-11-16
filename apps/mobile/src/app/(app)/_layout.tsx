import { Stack } from 'expo-router';
import { useEffect } from 'react';
import { listenForResponses, registerForPush } from '@/lib/notifications';
import { fonts, useColors } from '@/theme';

export default function AppLayout() {
  const c = useColors();
  useEffect(() => {
    // Re-register quietly if notifications are already allowed (tokens can change); never prompts here.
    void registerForPush(false).catch(() => {});
    return listenForResponses();
  }, []);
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
      <Stack.Screen name="assistant" options={{ title: 'Assistant' }} />
      <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
      <Stack.Screen name="notification-settings" options={{ title: 'Notifications' }} />
      <Stack.Screen name="pet/[id]/health" options={{ title: 'Health' }} />
      <Stack.Screen name="medication/[id]" options={{ title: '' }} />
      <Stack.Screen
        name="medication/form"
        options={{ title: 'Medication', presentation: 'modal' }}
      />
      <Stack.Screen
        name="vaccination/form"
        options={{ title: 'Vaccination', presentation: 'modal' }}
      />
      <Stack.Screen
        name="preventive/form"
        options={{ title: 'Preventive care', presentation: 'modal' }}
      />
      <Stack.Screen name="record/[id]" options={{ title: 'Health record' }} />
      <Stack.Screen
        name="record/form"
        options={{ title: 'Health record', presentation: 'modal' }}
      />
      <Stack.Screen
        name="event/form"
        options={{ title: 'Reminder or event', presentation: 'modal' }}
      />
      <Stack.Screen
        name="appointment/form"
        options={{ title: 'Appointment', presentation: 'modal' }}
      />
      <Stack.Screen name="calendar-item" options={{ title: '', presentation: 'modal' }} />
      <Stack.Screen name="family" options={{ title: 'Family & Caregivers' }} />
      <Stack.Screen name="invite" options={{ title: 'Invite someone', presentation: 'modal' }} />
      <Stack.Screen name="invitations" options={{ title: 'Invitations' }} />
      <Stack.Screen name="member/[id]" options={{ title: '' }} />
      <Stack.Screen name="tasks" options={{ title: 'Care tasks' }} />
      <Stack.Screen name="task/[id]" options={{ title: '' }} />
      <Stack.Screen name="task/form" options={{ title: 'Care task', presentation: 'modal' }} />
      <Stack.Screen name="sitter-access" options={{ title: 'Sitter Mode' }} />
      <Stack.Screen
        name="sitter-window"
        options={{ title: 'Sitter access', presentation: 'modal' }}
      />
      <Stack.Screen
        name="sitter-instructions/[id]"
        options={{ title: 'Sitter instructions', presentation: 'modal' }}
      />
      <Stack.Screen name="sitter" options={{ headerShown: false }} />
      <Stack.Screen name="handover/index" options={{ title: 'Handover reports' }} />
      <Stack.Screen name="handover/[id]" options={{ title: '' }} />
      <Stack.Screen
        name="handover/form"
        options={{ title: 'Handover report', presentation: 'modal' }}
      />
      <Stack.Screen name="activity" options={{ title: 'Activity' }} />
    </Stack>
  );
}
