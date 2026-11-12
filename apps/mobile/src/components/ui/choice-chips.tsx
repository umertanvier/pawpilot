import { Pressable, View } from 'react-native';
import { radius, useColors } from '@/theme';
import { Text } from './text';

/** Single-choice radio group rendered as chips. */
export function ChoiceChips<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label?: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const c = useColors();
  return (
    <View style={{ gap: 6 }}>
      {label ? (
        <Text variant="bodySm" weight="semibold">
          {label}
        </Text>
      ) : null}
      <View
        style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}
        accessibilityRole="radiogroup"
        accessibilityLabel={label}
      >
        {options.map((o) => {
          const on = o.value === value;
          return (
            <Pressable
              key={o.value}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              onPress={() => onChange(o.value)}
              style={{
                minHeight: 44,
                paddingHorizontal: 16,
                borderRadius: radius.pill,
                borderWidth: 1,
                justifyContent: 'center',
                borderColor: on ? c.primary : c.border,
                backgroundColor: on ? c.tilePeach : c.surface,
              }}
            >
              <Text weight="semibold" variant="bodySm">
                {o.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
