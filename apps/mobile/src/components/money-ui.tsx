import { formatMoney } from '@pawpilot/shared';
import { router } from 'expo-router';
import { Lock } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { radius, useColors } from '@/theme';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const monthName = (key: string, withYear = false) => {
  const [y, m] = key.split('-').map(Number) as [number, number];
  return withYear ? `${MONTHS[m - 1]} ${y}` : MONTHS[m - 1]!;
};

/** A dollar amount typed as text; parse it with parseMoneyToCents when saving. */
export function MoneyField({
  label,
  value,
  onChange,
  error,
  hint,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  hint?: string;
}) {
  return (
    <TextField
      label={label}
      value={value}
      onChangeText={onChange}
      keyboardType="decimal-pad"
      placeholder="0.00"
      error={error}
      hint={hint}
    />
  );
}

/** Shown instead of a feature the household's plan doesn't include. */
export function PlanGate({ title, body }: { title: string; body: string }) {
  const c = useColors();
  return (
    <Card style={{ gap: 10 }}>
      <View
        style={{
          width: 44,
          height: 44,
          borderRadius: radius.md,
          backgroundColor: c.tilePeach,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Lock size={20} color={c.primaryStrong} />
      </View>
      <Text variant="h3">{title}</Text>
      <Text tone="muted">{body}</Text>
      <Button title="See plans" onPress={() => router.push('/plan')} />
    </Card>
  );
}

/** Label on the left, value on the right. */
export function Row({
  label,
  value,
  sub,
  strong,
}: {
  label: string;
  value: ReactNode;
  sub?: string;
  strong?: boolean;
}) {
  return (
    <View
      style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 4 }}
    >
      <View style={{ flex: 1 }}>
        <Text weight={strong ? 'bold' : 'regular'}>{label}</Text>
        {sub ? (
          <Text variant="caption" tone="muted">
            {sub}
          </Text>
        ) : null}
      </View>
      {typeof value === 'string' ? (
        <Text weight={strong ? 'extrabold' : 'semibold'} style={{ fontVariant: ['tabular-nums'] }}>
          {value}
        </Text>
      ) : (
        value
      )}
    </View>
  );
}

export function Pill({
  label,
  tone = 'muted',
}: {
  label: string;
  tone?: 'muted' | 'warning' | 'danger' | 'success';
}) {
  const c = useColors();
  const [bg, fg] = {
    muted: [c.surfaceMuted, c.textMuted],
    warning: [c.warningBg, c.warning],
    danger: [c.dangerBg, c.danger],
    success: [c.successBg, c.success],
  }[tone];
  return (
    <View
      style={{
        alignSelf: 'flex-start',
        backgroundColor: bg,
        borderRadius: radius.pill,
        paddingHorizontal: 10,
        paddingVertical: 2,
      }}
    >
      <Text variant="caption" weight="bold" style={{ color: fg }}>
        {label}
      </Text>
    </View>
  );
}

/**
 * Columns by month: paid (and optionally estimated) side by side. Tap a month for its figures;
 * the whole chart also has a text summary for screen readers.
 */
export function MonthBars({
  months,
  paid,
  estimated,
  height = 120,
}: {
  months: string[];
  paid: (number | null)[];
  estimated?: (number | null)[];
  height?: number;
}) {
  const c = useColors();
  const [sel, setSel] = useState<number | null>(null);
  const max = Math.max(1, ...paid.map((v) => v ?? 0), ...(estimated ?? []).map((v) => v ?? 0));
  const summary = months
    .map(
      (m, i) =>
        `${monthName(m, true)}: ${formatMoney(paid[i] ?? 0)} paid${estimated ? `, ${formatMoney(estimated[i] ?? 0)} estimated` : ''}`,
    )
    .join('. ');
  return (
    <View style={{ gap: 8 }}>
      {estimated ? (
        <View style={{ flexDirection: 'row', gap: 14 }}>
          <Legend color={c.chartEstimated} label="Estimated" />
          <Legend color={c.chartPaid} label="Paid" />
        </View>
      ) : null}
      <View
        accessible
        accessibilityLabel={summary}
        style={{
          flexDirection: 'row',
          alignItems: 'flex-end',
          height,
          gap: 3,
          borderBottomWidth: 1,
          borderColor: c.chartGrid,
        }}
      >
        {months.map((m, i) => (
          <Pressable
            key={m}
            onPress={() => setSel(sel === i ? null : i)}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={{
              flex: 1,
              height: '100%',
              flexDirection: 'row',
              alignItems: 'flex-end',
              justifyContent: 'center',
              gap: 1,
              backgroundColor: sel === i ? c.surfaceMuted : 'transparent',
              borderRadius: 4,
            }}
          >
            {estimated ? (
              <View
                style={{
                  width: '42%',
                  maxWidth: 12,
                  height: ((estimated[i] ?? 0) / max) * height,
                  backgroundColor: c.chartEstimated,
                  borderTopLeftRadius: 3,
                  borderTopRightRadius: 3,
                }}
              />
            ) : null}
            <View
              style={{
                width: estimated ? '42%' : '70%',
                maxWidth: 16,
                height: ((paid[i] ?? 0) / max) * height,
                backgroundColor: c.chartPaid,
                borderTopLeftRadius: 3,
                borderTopRightRadius: 3,
              }}
            />
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text variant="caption" tone="muted">
          {monthName(months[0]!, true)}
        </Text>
        <Text variant="caption" tone="muted">
          {monthName(months[months.length - 1]!, true)}
        </Text>
      </View>
      {sel !== null ? (
        <Text variant="bodySm">
          {monthName(months[sel]!, true)}: {formatMoney(paid[sel] ?? 0)} paid
          {estimated ? ` · ${formatMoney(estimated[sel] ?? 0)} estimated` : ''}
        </Text>
      ) : (
        <Text variant="caption" tone="muted">
          Tap a month to see its figures.
        </Text>
      )}
    </View>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: color }} />
      <Text variant="bodySm" tone="muted">
        {label}
      </Text>
    </View>
  );
}

/** Horizontal bars, largest first, value at the end. */
export function ShareBars({ rows }: { rows: { key: string; label: string; cents: number }[] }) {
  const c = useColors();
  const max = Math.max(1, ...rows.map((r) => r.cents));
  return (
    <View style={{ gap: 10 }}>
      {rows.map((r) => (
        <View key={r.key} style={{ gap: 4 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <Text style={{ flex: 1 }} numberOfLines={1}>
              {r.label}
            </Text>
            <Text weight="semibold">{formatMoney(r.cents)}</Text>
          </View>
          <View
            style={{
              height: 8,
              width: `${Math.max(1, (r.cents / max) * 100)}%`,
              backgroundColor: c.chartPaid,
              borderTopRightRadius: 4,
              borderBottomRightRadius: 4,
            }}
          />
        </View>
      ))}
    </View>
  );
}

/** A picker of options as chips with a label (pets, categories). */
export function OptionChips<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const c = useColors();
  return (
    <View style={{ gap: 6 }}>
      <Text variant="bodySm" weight="semibold">
        {label}
      </Text>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={label}
        style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}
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
                minHeight: 40,
                paddingHorizontal: 14,
                borderRadius: radius.pill,
                borderWidth: 1,
                justifyContent: 'center',
                borderColor: on ? c.primary : c.border,
                backgroundColor: on ? c.tilePeach : c.surface,
              }}
            >
              <Text variant="bodySm" weight="semibold">
                {o.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** A tappable card row that opens another screen. */
export function LinkCard({
  title,
  sub,
  right,
  onPress,
  label,
}: {
  title: string;
  sub?: string;
  right?: ReactNode;
  onPress: () => void;
  label?: string;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label ?? title} onPress={onPress}>
      <Card style={{ gap: 4, flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text weight="semibold">{title}</Text>
          {sub ? (
            <Text variant="bodySm" tone="muted">
              {sub}
            </Text>
          ) : null}
        </View>
        {right}
      </Card>
    </Pressable>
  );
}
