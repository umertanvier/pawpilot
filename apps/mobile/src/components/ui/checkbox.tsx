import { Check } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import { useColors } from '@/theme';
import { Text } from './text';

export function Checkbox({
  checked,
  onChange,
  label,
  error,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  error?: string;
}) {
  const c = useColors();
  return (
    <View style={{ gap: 4 }}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        accessibilityLabel={label}
        onPress={() => onChange(!checked)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 }}
      >
        <View
          style={{
            width: 24,
            height: 24,
            borderRadius: 6,
            borderWidth: 2,
            borderColor: checked ? c.primary : c.border,
            backgroundColor: checked ? c.primary : c.surface,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {checked && <Check size={16} color={c.onPrimary} strokeWidth={3} />}
        </View>
        <Text style={{ flex: 1 }}>{label}</Text>
      </Pressable>
      {error ? (
        <Text variant="bodySm" tone="danger" weight="medium" style={{ marginLeft: 36 }}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}
