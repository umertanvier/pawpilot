import { US_TIMEZONES } from '@pawpilot/shared';
import { Pressable, View } from 'react-native';
import { radius, useColors } from '@/theme';
import { Text } from './ui/text';

/** Simple, accessible list of US time zones (radio group). */
export function TimezonePicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (tz: string) => void;
}) {
  const c = useColors();
  const options = US_TIMEZONES.some((t) => t.id === value)
    ? US_TIMEZONES
    : [{ id: value, label: value.replace(/_/g, ' ') }, ...US_TIMEZONES];
  return (
    <View style={{ gap: 6 }} accessibilityRole="radiogroup" accessibilityLabel="Time zone">
      <Text variant="bodySm" weight="semibold">
        Time zone
      </Text>
      <View
        style={{
          borderWidth: 1,
          borderColor: c.border,
          borderRadius: radius.md,
          overflow: 'hidden',
        }}
      >
        {options.map((t, i) => {
          const selected = t.id === value;
          return (
            <Pressable
              key={t.id}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              onPress={() => onChange(t.id)}
              style={{
                minHeight: 48,
                paddingHorizontal: 14,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: selected ? c.surfaceMuted : c.surface,
                borderTopWidth: i ? 1 : 0,
                borderTopColor: c.border,
              }}
            >
              <Text weight={selected ? 'semibold' : 'regular'}>{t.label}</Text>
              {selected ? (
                <Text tone="primary" weight="bold">
                  ✓
                </Text>
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
