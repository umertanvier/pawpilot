import DateTimePicker from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { formatDateUS } from '@pawpilot/shared';
import { fonts, radius, useColors } from '@/theme';
import { Button } from './button';
import { Text } from './text';

const toIso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fromIso = (s: string) => {
  const [y, m, d] = s.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
};

/** Native date picker storing YYYY-MM-DD. `max` stops future dates. */
export function DateField({
  label,
  value,
  onChange,
  max,
  error,
  optional,
}: {
  label: string;
  value: string | null;
  onChange: (v: string | null) => void;
  max?: string;
  error?: string;
  optional?: boolean;
}) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Text variant="bodySm" weight="semibold">
        {label}
      </Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${value ? formatDateUS(value) : 'not set'}`}
          onPress={() => setOpen(true)}
          style={{
            flex: 1,
            minHeight: 50,
            borderWidth: 1,
            borderRadius: radius.md,
            borderColor: error ? c.danger : c.border,
            backgroundColor: c.surface,
            justifyContent: 'center',
            paddingHorizontal: 14,
          }}
        >
          <Text style={{ fontFamily: fonts.regular }} tone={value ? 'default' : 'muted'}>
            {value ? formatDateUS(value) : 'Choose a date'}
          </Text>
        </Pressable>
        {optional && value ? (
          <Button title="Clear" variant="ghost" onPress={() => onChange(null)} />
        ) : null}
      </View>
      {error ? (
        <Text variant="bodySm" tone="danger" weight="medium">
          {error}
        </Text>
      ) : null}
      {open && (
        <View
          style={
            Platform.OS === 'ios'
              ? { backgroundColor: c.surface, borderRadius: radius.md }
              : undefined
          }
        >
          <DateTimePicker
            value={value ? fromIso(value) : max ? fromIso(max) : new Date()}
            mode="date"
            display={Platform.OS === 'ios' ? 'inline' : 'default'}
            maximumDate={max ? fromIso(max) : undefined}
            onChange={(event, date) => {
              if (Platform.OS === 'android') setOpen(false);
              if (event.type === 'set' && date) onChange(toIso(date));
            }}
          />
          {Platform.OS === 'ios' && (
            <Button title="Done" variant="ghost" onPress={() => setOpen(false)} />
          )}
        </View>
      )}
    </View>
  );
}
