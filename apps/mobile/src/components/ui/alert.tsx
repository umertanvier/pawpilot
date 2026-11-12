import { View } from 'react-native';
import { radius, useColors } from '@/theme';
import { Text } from './text';

export function Alert({
  tone = 'info',
  title,
  message,
}: {
  tone?: 'info' | 'success' | 'warning' | 'danger';
  title?: string;
  message?: string;
}) {
  const c = useColors();
  const map = {
    info: [c.infoBg, c.info],
    success: [c.successBg, c.success],
    warning: [c.warningBg, c.warning],
    danger: [c.dangerBg, c.danger],
  } as const;
  const [bg, fg] = map[tone];
  return (
    <View
      accessibilityRole="alert"
      style={{ backgroundColor: bg, borderRadius: radius.md, padding: 14, gap: 2 }}
    >
      {title ? (
        <Text weight="semibold" style={{ color: fg }}>
          {title}
        </Text>
      ) : null}
      {message ? (
        <Text variant="bodySm" style={{ color: fg }}>
          {message}
        </Text>
      ) : null}
    </View>
  );
}
