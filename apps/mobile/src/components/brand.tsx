import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { View } from 'react-native';
import { useColors } from '@/theme';
import { Text } from './ui/text';

export function Brand({ size = 36 }: { size?: number }) {
  const c = useColors();
  return (
    <View
      style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}
      accessibilityRole="header"
      accessibilityLabel="PawPilot"
    >
      <Svg width={size} height={size} viewBox="0 0 64 64">
        <Rect width={64} height={64} rx={16} fill={c.primary} />
        <Circle cx={20} cy={24} r={5} fill={c.bg} />
        <Circle cx={29} cy={17} r={5} fill={c.bg} />
        <Circle cx={39} cy={17} r={5} fill={c.bg} />
        <Circle cx={47} cy={25} r={5} fill={c.bg} />
        <Path
          d="M33 29c7 0 13 7 13 14 0 5-4 7-8 6l-5-2-5 2c-4 1-8-1-8-6 0-7 6-14 13-14z"
          fill={c.bg}
        />
        <Path d="M33 34l4 10-4-2-4 2z" fill={c.primary} />
      </Svg>
      <Text variant="h2">PawPilot</Text>
    </View>
  );
}
