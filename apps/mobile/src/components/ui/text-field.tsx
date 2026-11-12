import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { fonts, radius, useColors } from '@/theme';
import { Text } from './text';

export function TextField({
  label,
  error,
  hint,
  style,
  ...rest
}: TextInputProps & { label: string; error?: string; hint?: string }) {
  {
    const c = useColors();
    return (
      <View style={{ gap: 6 }}>
        <Text variant="bodySm" weight="semibold">
          {label}
        </Text>
        <TextInput
          accessibilityLabel={label}
          accessibilityHint={error ?? hint}
          placeholderTextColor={c.textMuted}
          style={[
            styles.input,
            {
              backgroundColor: c.surface,
              borderColor: error ? c.danger : c.border,
              color: c.text,
              fontFamily: fonts.regular,
            },
            style,
          ]}
          {...rest}
        />
        {error ? (
          <Text variant="bodySm" tone="danger" weight="medium" accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : hint ? (
          <Text variant="bodySm" tone="muted">
            {hint}
          </Text>
        ) : null}
      </View>
    );
  }
}

const styles = StyleSheet.create({
  input: {
    minHeight: 50,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    fontSize: 16,
  },
});
