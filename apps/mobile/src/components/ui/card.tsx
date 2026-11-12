import { View, type ViewProps } from 'react-native';
import { radius, useColors } from '@/theme';

export function Card({ style, ...rest }: ViewProps) {
  const c = useColors();
  return (
    <View
      style={[
        {
          backgroundColor: c.surface,
          borderRadius: radius.xl,
          padding: 20,
          gap: 12,
          shadowColor: '#2B2118',
          shadowOpacity: 0.06,
          shadowRadius: 16,
          shadowOffset: { width: 0, height: 4 },
          elevation: 2,
        },
        style,
      ]}
      {...rest}
    />
  );
}
