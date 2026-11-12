import { Text as RNText, type TextProps } from 'react-native';
import { fonts, typeScale, useColors } from '@/theme';

type Variant = 'display' | 'h1' | 'h2' | 'h3' | 'body' | 'bodySm' | 'caption';

export function Text({
  variant = 'body',
  tone = 'default',
  weight,
  style,
  ...rest
}: TextProps & {
  variant?: Variant;
  tone?: 'default' | 'muted' | 'primary' | 'danger' | 'success' | 'onPrimary';
  weight?: keyof typeof fonts;
}) {
  const c = useColors();
  const [size, lh] = typeScale[variant];
  const color = {
    default: c.text,
    muted: c.textMuted,
    primary: c.primaryStrong,
    danger: c.danger,
    success: c.success,
    onPrimary: c.onPrimary,
  }[tone];
  const fontFamily =
    fonts[
      weight ??
        (variant === 'display' || variant === 'h1'
          ? 'extrabold'
          : variant.startsWith('h')
            ? 'bold'
            : 'regular')
    ];
  return (
    <RNText
      maxFontSizeMultiplier={2}
      style={[{ fontSize: size, lineHeight: lh, color, fontFamily }, style]}
      {...rest}
    />
  );
}
