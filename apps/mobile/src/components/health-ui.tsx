import DateTimePicker from '@react-native-community/datetimepicker';
import { Plus, X } from 'lucide-react-native';
import { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import {
  OCCURRENCE_STATUS_LABEL,
  PROVENANCE_LABEL,
  describeLead,
  describeRecurrence,
  formatTimeOfDay,
  type CalendarItemKind,
  type OccurrenceStatus,
  type Provenance,
} from '@pawpilot/shared';
import { fonts, radius, useColors, type Colors } from '@/theme';
import { Button } from './ui/button';
import { Text } from './ui/text';

export function kindColor(c: Colors, kind: CalendarItemKind): { dot: string; tile: string } {
  return {
    appointment: { dot: '#3d7fb8', tile: c.tileSky },
    medication: { dot: '#7a5bb0', tile: c.tileLavender },
    preventive: { dot: '#2f8a63', tile: c.tileMint },
    vaccination: { dot: '#c4693a', tile: c.tilePeach },
    refill: { dot: '#a3782b', tile: c.tilePeach },
    event: { dot: '#5d6b63', tile: c.surfaceMuted },
    task: { dot: '#b8563d', tile: c.tilePeach },
  }[kind];
}

const EXTRA: Record<string, string> = {
  overdue: 'Overdue',
  due_soon: 'Due soon',
  upcoming: 'Upcoming',
  none: 'No due date',
  missed: 'Missed appointment',
};

export function StatusPill({ status }: { status: string }) {
  const c = useColors();
  const tone =
    status === 'completed'
      ? { bg: c.successBg, fg: c.success }
      : status === 'unanswered' || status === 'due_soon'
        ? { bg: c.warningBg, fg: c.warning }
        : status === 'overdue'
          ? { bg: c.dangerBg, fg: c.danger }
          : status === 'notified'
            ? { bg: c.infoBg, fg: c.info }
            : { bg: c.surfaceMuted, fg: c.text };
  return (
    <View
      style={{
        backgroundColor: tone.bg,
        borderRadius: 999,
        paddingHorizontal: 10,
        paddingVertical: 3,
        alignSelf: 'flex-start',
      }}
    >
      <Text variant="caption" weight="bold" style={{ color: tone.fg }}>
        {OCCURRENCE_STATUS_LABEL[status as OccurrenceStatus] ?? EXTRA[status] ?? status}
      </Text>
    </View>
  );
}

export function ProvenanceBadge({ provenance }: { provenance: Provenance }) {
  const c = useColors();
  return (
    <View
      style={{
        backgroundColor: provenance === 'document_confirmed' ? c.tileSky : c.surfaceMuted,
        borderRadius: 999,
        paddingHorizontal: 10,
        paddingVertical: 3,
        alignSelf: 'flex-start',
      }}
    >
      <Text
        variant="caption"
        weight="semibold"
        tone={provenance === 'document_confirmed' ? 'default' : 'muted'}
      >
        {PROVENANCE_LABEL[provenance]}
      </Text>
    </View>
  );
}

/** Pick a time of day (HH:MM, 24-hour internally, shown as 8:00 AM). */
export function TimeField({
  label,
  value,
  onChange,
  error,
  onRemove,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  onRemove?: () => void;
}) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const [h, m] = value.split(':').map(Number) as [number, number];
  const d = new Date();
  d.setHours(h || 0, m || 0, 0, 0);
  return (
    <View style={{ gap: 6 }}>
      <Text variant="bodySm" weight="semibold">
        {label}
      </Text>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${formatTimeOfDay(value)}`}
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
          <Text style={{ fontFamily: fonts.regular }}>{formatTimeOfDay(value)}</Text>
        </Pressable>
        {onRemove ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Remove ${label}`}
            onPress={onRemove}
            hitSlop={8}
            style={{ padding: 10 }}
          >
            <X size={20} color={c.textMuted} />
          </Pressable>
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
            value={d}
            mode="time"
            display={Platform.OS === 'ios' ? 'spinner' : 'default'}
            onChange={(event, date) => {
              if (Platform.OS === 'android') setOpen(false);
              if (event.type === 'set' && date)
                onChange(
                  `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`,
                );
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

export function TimesEditor({
  value,
  onChange,
  error,
}: {
  value: string[];
  onChange: (v: string[]) => void;
  error?: string;
}) {
  const c = useColors();
  return (
    <View style={{ gap: 10 }}>
      {value.map((t, i) => (
        <TimeField
          key={i}
          label={`Time ${i + 1}`}
          value={t}
          onChange={(v) => onChange(value.map((x, j) => (j === i ? v : x)))}
          onRemove={value.length > 1 ? () => onChange(value.filter((_, j) => j !== i)) : undefined}
        />
      ))}
      {value.length < 8 && (
        <Pressable
          accessibilityRole="button"
          onPress={() => onChange([...value, value.length ? '20:00' : '08:00'])}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 }}
        >
          <Plus size={18} color={c.primaryStrong} />
          <Text tone="primary" weight="semibold">
            Add a time
          </Text>
        </Pressable>
      )}
      {error ? (
        <Text variant="bodySm" tone="danger" weight="medium">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

export type RecurrenceValue = {
  freq: 'daily' | 'weekly' | 'monthly' | 'yearly';
  interval: number;
  byWeekday?: number[];
  until?: string | null;
} | null;
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** How often something repeats — always chosen by the person. */
export function RecurrenceEditor({
  value,
  onChange,
  startDate,
  allowNone = true,
  noneLabel = 'Once',
}: {
  value: RecurrenceValue;
  onChange: (v: RecurrenceValue) => void;
  startDate: string;
  allowNone?: boolean;
  noneLabel?: string;
}) {
  const c = useColors();
  const opts: { v: 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly'; label: string }[] = [
    ...(allowNone ? [{ v: 'none' as const, label: noneLabel }] : []),
    { v: 'daily', label: 'Daily' },
    { v: 'weekly', label: 'Weekly' },
    { v: 'monthly', label: 'Monthly' },
    { v: 'yearly', label: 'Yearly' },
  ];
  const cur = value?.freq ?? 'none';
  const chip = (on: boolean) => ({
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 999,
    justifyContent: 'center' as const,
    backgroundColor: on ? c.primary : c.surface,
    borderWidth: 1,
    borderColor: on ? c.primary : c.border,
  });
  return (
    <View style={{ gap: 10 }}>
      <Text variant="bodySm" weight="semibold">
        Repeats
      </Text>
      <View
        style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}
        accessibilityRole="radiogroup"
      >
        {opts.map((o) => (
          <Pressable
            key={o.v}
            accessibilityRole="radio"
            accessibilityState={{ checked: cur === o.v }}
            onPress={() =>
              onChange(
                o.v === 'none'
                  ? null
                  : {
                      freq: o.v,
                      interval: value?.interval ?? 1,
                      byWeekday: o.v === 'weekly' ? value?.byWeekday : undefined,
                      until: value?.until ?? null,
                    },
              )
            }
            style={chip(cur === o.v)}
          >
            <Text weight="semibold" style={{ color: cur === o.v ? c.onPrimary : c.text }}>
              {o.label}
            </Text>
          </Pressable>
        ))}
      </View>
      {value && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Text>Every</Text>
          <Button
            title="−"
            variant="secondary"
            onPress={() => onChange({ ...value, interval: Math.max(1, value.interval - 1) })}
            accessibilityLabel="Less often"
          />
          <Text weight="bold" style={{ minWidth: 28, textAlign: 'center' }}>
            {value.interval}
          </Text>
          <Button
            title="+"
            variant="secondary"
            onPress={() => onChange({ ...value, interval: Math.min(365, value.interval + 1) })}
            accessibilityLabel="More often"
          />
          <Text>
            {
              {
                daily: ['day', 'days'],
                weekly: ['week', 'weeks'],
                monthly: ['month', 'months'],
                yearly: ['year', 'years'],
              }[value.freq][value.interval === 1 ? 0 : 1]
            }
          </Text>
        </View>
      )}
      {value?.freq === 'weekly' && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {DAYS.map((d, i) => {
            const on = value.byWeekday?.includes(i) ?? false;
            return (
              <Pressable
                key={d}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                accessibilityLabel={d}
                onPress={() => {
                  const set = new Set(value.byWeekday ?? []);
                  if (on) set.delete(i);
                  else set.add(i);
                  onChange({ ...value, byWeekday: [...set].sort() });
                }}
                style={{ ...chip(on), minWidth: 48, alignItems: 'center' }}
              >
                <Text weight="semibold" style={{ color: on ? c.onPrimary : c.text }}>
                  {d}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
      {value && (
        <Text variant="bodySm" tone="muted">
          {describeRecurrence(value as never, startDate)}
        </Text>
      )}
    </View>
  );
}

export function LeadChips({
  value,
  onChange,
  choices,
  label = 'Remind me',
}: {
  value: number[];
  onChange: (v: number[]) => void;
  choices: number[];
  label?: string;
}) {
  const c = useColors();
  return (
    <View style={{ gap: 8 }}>
      <Text variant="bodySm" weight="semibold">
        {label}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {choices.map((m) => {
          const on = value.includes(m);
          return (
            <Pressable
              key={m}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              onPress={() =>
                onChange(
                  on
                    ? value.filter((x) => x !== m)
                    : [...value, m].sort((a, b) => b - a).slice(0, 4),
                )
              }
              style={{
                minHeight: 44,
                paddingHorizontal: 14,
                borderRadius: 999,
                justifyContent: 'center',
                backgroundColor: on ? c.primary : c.surface,
                borderWidth: 1,
                borderColor: on ? c.primary : c.border,
              }}
            >
              <Text weight="semibold" style={{ color: on ? c.onPrimary : c.text }}>
                {describeLead(m)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Segmented control (tabs within a screen). */
export function Segments<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: readonly { value: T; label: string; badge?: number }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  const c = useColors();
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={label}
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            style={{
              minHeight: 40,
              paddingHorizontal: 14,
              borderRadius: 999,
              justifyContent: 'center',
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              backgroundColor: on ? c.primary : c.surface,
              borderWidth: 1,
              borderColor: on ? c.primary : c.border,
            }}
          >
            <Text weight="semibold" style={{ color: on ? c.onPrimary : c.text }}>
              {o.label}
            </Text>
            {o.badge ? (
              <View
                style={{
                  backgroundColor: on ? c.onPrimary : c.primary,
                  borderRadius: 999,
                  paddingHorizontal: 6,
                }}
              >
                <Text
                  variant="caption"
                  weight="bold"
                  style={{ color: on ? c.primary : c.onPrimary }}
                >
                  {o.badge}
                </Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}
