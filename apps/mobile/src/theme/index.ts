import { palette, radius, spacing, typeScale } from '@pawpilot/design-tokens';
import { useColorScheme } from 'react-native';

export type Colors = (typeof palette)['light'] | (typeof palette)['dark'];

export function useColors(): Colors {
  return useColorScheme() === 'dark' ? palette.dark : palette.light;
}

export const fonts = {
  regular: 'PlusJakartaSans_400Regular',
  medium: 'PlusJakartaSans_500Medium',
  semibold: 'PlusJakartaSans_600SemiBold',
  bold: 'PlusJakartaSans_700Bold',
  extrabold: 'PlusJakartaSans_800ExtraBold',
} as const;

export { radius, spacing, typeScale };
