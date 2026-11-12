import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '@/theme';

/** Scrollable, keyboard-aware screen with safe-area padding and the brand background. */
export function Screen({
  children,
  edges = 'top',
}: {
  children: ReactNode;
  edges?: 'top' | 'none';
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: c.bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          padding: 16,
          paddingTop: edges === 'top' ? insets.top + 12 : 16,
          paddingBottom: insets.bottom + 32,
        }}
      >
        <View style={{ gap: 20, width: '100%', maxWidth: 640, alignSelf: 'center' }}>
          {children}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
