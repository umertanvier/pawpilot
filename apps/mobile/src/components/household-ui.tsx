import DateTimePicker from '@react-native-community/datetimepicker';
import {
  ROLE_LABELS,
  formatDateUS,
  formatTimeOfDay,
  localParts,
  type MemberDto,
  type SitterAccessDto,
} from '@pawpilot/shared';
import { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { fonts, radius, useColors } from '@/theme';
import { Button } from './ui/button';
import { Text } from './ui/text';

/** "Mon, Nov 17, 6:00 PM" in the household's time zone. */
export function when(iso: string, tz: string) {
  const p = localParts(new Date(iso), tz);
  return `${formatDateUS(p.date)}, ${formatTimeOfDay(p.time)}`;
}

const pad = (n: number) => String(n).padStart(2, '0');
const localLabel = (d: Date) =>
  `${formatDateUS(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`)}, ${formatTimeOfDay(`${pad(d.getHours())}:${pad(d.getMinutes())}`)}`;

/** Date + time picker storing an ISO instant (the phone's local time). */
export function DateTimeField({
  label,
  value,
  onChange,
  error,
}: {
  label: string;
  value: string;
  onChange: (iso: string) => void;
  error?: string;
}) {
  const c = useColors();
  const [open, setOpen] = useState<'date' | 'time' | null>(null);
  const d = new Date(value);
  return (
    <View style={{ gap: 6 }}>
      <Text variant="bodySm" weight="semibold">
        {label}
      </Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label} date: ${localLabel(d)}`}
          onPress={() => setOpen('date')}
          style={{
            flex: 3,
            minHeight: 50,
            borderWidth: 1,
            borderRadius: radius.md,
            borderColor: error ? c.danger : c.border,
            backgroundColor: c.surface,
            justifyContent: 'center',
            paddingHorizontal: 14,
          }}
        >
          <Text style={{ fontFamily: fonts.regular }}>
            {formatDateUS(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`)}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label} time`}
          onPress={() => setOpen('time')}
          style={{
            flex: 2,
            minHeight: 50,
            borderWidth: 1,
            borderRadius: radius.md,
            borderColor: error ? c.danger : c.border,
            backgroundColor: c.surface,
            justifyContent: 'center',
            paddingHorizontal: 14,
          }}
        >
          <Text style={{ fontFamily: fonts.regular }}>
            {formatTimeOfDay(`${pad(d.getHours())}:${pad(d.getMinutes())}`)}
          </Text>
        </Pressable>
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
            value={d}
            mode={open}
            display={Platform.OS === 'ios' ? (open === 'date' ? 'inline' : 'spinner') : 'default'}
            onChange={(event, date) => {
              if (Platform.OS === 'android') setOpen(null);
              if (event.type === 'set' && date) {
                const next = new Date(d);
                if (open === 'date')
                  next.setFullYear(date.getFullYear(), date.getMonth(), date.getDate());
                else next.setHours(date.getHours(), date.getMinutes(), 0, 0);
                onChange(next.toISOString());
              }
            }}
          />
          {Platform.OS === 'ios' && (
            <Button title="Done" variant="ghost" onPress={() => setOpen(null)} />
          )}
        </View>
      )}
    </View>
  );
}

export const SITTER_STATE: Record<SitterAccessDto['state'], string> = {
  upcoming: 'Starts soon',
  active: 'Sitting now',
  ended: 'Ended',
  revoked: 'Ended early',
};

export function RolePill({ role }: { role: MemberDto['role'] }) {
  const c = useColors();
  const bg = {
    owner: c.tilePeach,
    family: c.tileSky,
    caregiver: c.tileLavender,
    sitter: c.surfaceMuted,
  }[role];
  return (
    <View
      style={{
        backgroundColor: bg,
        borderRadius: radius.pill,
        paddingHorizontal: 9,
        paddingVertical: 2,
      }}
    >
      <Text variant="caption" weight="bold">
        {ROLE_LABELS[role]}
      </Text>
    </View>
  );
}
