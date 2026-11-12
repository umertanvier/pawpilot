import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  type PressableProps,
} from 'react-native';
import { minTouchTarget } from '@pawpilot/design-tokens';
import { radius, useColors } from '@/theme';
import { Text } from './text';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

export function Button({
  title,
  variant = 'primary',
  loading,
  disabled,
  style,
  ...rest
}: Omit<PressableProps, 'children'> & { title: string; variant?: Variant; loading?: boolean }) {
  const c = useColors();
  const bg = { primary: c.primary, secondary: c.surface, ghost: 'transparent', danger: c.danger }[
    variant
  ];
  const fg = { primary: c.onPrimary, secondary: c.text, ghost: c.primaryStrong, danger: '#FFFFFF' }[
    variant
  ];
  const isDisabled = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!isDisabled, busy: !!loading }}
      accessibilityLabel={title}
      disabled={isDisabled}
      style={(state) => [
        styles.base,
        {
          backgroundColor: bg,
          borderColor: variant === 'secondary' ? c.border : 'transparent',
          opacity: isDisabled ? 0.6 : state.pressed ? 0.85 : 1,
          minHeight: Platform.OS === 'android' ? minTouchTarget.android : 48,
        },
        typeof style === 'function' ? style(state) : style,
      ]}
      {...rest}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <Text weight="semibold" style={{ color: fg }}>
          {title}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radius.pill,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
});
