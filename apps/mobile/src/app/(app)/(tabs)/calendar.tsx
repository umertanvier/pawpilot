import {
  CALENDAR_ITEM_KINDS,
  CALENDAR_ITEM_LABEL,
  addDays,
  formatTimeOfDay,
  localParts,
  todayIn,
  weekdayOf,
  zonedTimeToUtc,
  type CalendarItemDto,
  type CalendarItemKind,
  type PetDto,
} from '@pawpilot/shared';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { ChevronLeft, ChevronRight, Plus, SlidersHorizontal } from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ItemRow, openItem } from '@/components/calendar-ui';
import { Segments, kindColor } from '@/components/health-ui';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Text } from '@/components/ui/text';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { healthApi } from '@/lib/health';
import { petsApi } from '@/lib/pets';
import { radius, useColors } from '@/theme';

type View_ = 'day' | 'week' | 'month';
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const label = (iso: string) => {
  const [, m, d] = iso.split('-').map(Number) as [number, number, number];
  return `${DAYS[weekdayOf(iso)]}, ${MONTHS[m - 1]!.slice(0, 3)} ${d}`;
};

function range(view: View_, date: string) {
  if (view === 'day') return { start: date, days: 1 };
  if (view === 'week') return { start: addDays(date, -weekdayOf(date)), days: 7 };
  const first = `${date.slice(0, 7)}-01`;
  const start = addDays(first, -weekdayOf(first));
  const next = addDays(`${date.slice(0, 7)}-28`, 4).slice(0, 7) + '-01';
  const last = addDays(next, -1);
  const end = addDays(last, 6 - weekdayOf(last));
  return { start, days: Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000) + 1 };
}
function shift(view: View_, date: string, dir: 1 | -1) {
  if (view === 'day') return addDays(date, dir);
  if (view === 'week') return addDays(date, 7 * dir);
  const [y, m] = date.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1 + dir, 1)).toISOString().slice(0, 10);
}

export default function CalendarTab() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { me } = useAuth();
  const params = useLocalSearchParams<{ date?: string }>();
  const tz = me?.households[0]?.timezone ?? me?.timezone ?? 'America/New_York';
  const today = todayIn(tz);
  const [view, setView] = useState<View_>('week');
  const [date, setDate] = useState(
    params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : today,
  );
  const [selected, setSelected] = useState(date);
  const [items, setItems] = useState<CalendarItemDto[] | null>(null);
  const [pets, setPets] = useState<PetDto[]>([]);
  const [petId, setPetId] = useState('');
  const [kinds, setKinds] = useState<CalendarItemKind[]>([]);
  const [status, setStatus] = useState<'all' | 'open' | 'done'>('all');
  const [filters, setFilters] = useState(false);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const { start, days } = range(view, date);

  const load = useCallback(async () => {
    try {
      const [list, p] = await Promise.all([
        healthApi.calendar({
          from: zonedTimeToUtc(start, '00:00', tz).toISOString(),
          to: zonedTimeToUtc(addDays(start, days), '00:00', tz).toISOString(),
          petId: petId || undefined,
          kinds: kinds.length ? kinds.join(',') : undefined,
          status,
        }),
        petsApi.list(),
      ]);
      setItems(list.sort((a, b) => a.start.localeCompare(b.start)));
      setPets(p);
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [start, days, tz, petId, kinds, status]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const byDay = useMemo(() => {
    const m = new Map<string, CalendarItemDto[]>();
    for (const i of items ?? []) {
      const d = localParts(new Date(i.start), tz).date;
      m.set(d, [...(m.get(d) ?? []), i]);
    }
    return m;
  }, [items, tz]);

  const title =
    view === 'month'
      ? `${MONTHS[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`
      : view === 'week'
        ? `Week of ${label(start)}`
        : date === today
          ? `Today · ${label(date)}`
          : label(date);
  const canAdd = pets.some((p) => p.permissions.editRecords);
  const visibleDays =
    view === 'month' ? [selected] : Array.from({ length: days }, (_, i) => addDays(start, i));

  return (
    <ScrollView
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={{
        padding: 16,
        paddingTop: insets.top + 12,
        paddingBottom: 40,
        gap: 16,
      }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await load();
            setRefreshing(false);
          }}
        />
      }
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text variant="h1">Calendar</Text>
        <View style={{ flexDirection: 'row', gap: 4 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Filters"
            accessibilityState={{ expanded: filters }}
            hitSlop={6}
            style={{ padding: 10 }}
            onPress={() => setFilters((f) => !f)}
          >
            <SlidersHorizontal
              size={22}
              color={petId || kinds.length || status !== 'all' ? c.primary : c.text}
            />
          </Pressable>
          {canAdd ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Add to the calendar"
              hitSlop={6}
              style={{ padding: 10 }}
              onPress={() => setAdding((a) => !a)}
            >
              <Plus size={24} color={c.primaryStrong} />
            </Pressable>
          ) : null}
        </View>
      </View>

      {adding ? (
        <Card>
          <Text variant="h3">Add to the calendar</Text>
          <Button
            title="Appointment"
            variant="secondary"
            onPress={() => {
              setAdding(false);
              router.push({ pathname: '/appointment/form', params: { date: selected } });
            }}
          />
          <Button
            title="Reminder or event"
            variant="secondary"
            onPress={() => {
              setAdding(false);
              router.push({ pathname: '/event/form', params: { date: selected } });
            }}
          />
          <Text variant="bodySm" tone="muted">
            Medications and preventive care are added from each pet’s Health page.
          </Text>
        </Card>
      ) : null}

      {filters ? (
        <Card>
          <Text variant="bodySm" weight="semibold">
            Pet
          </Text>
          <Segments
            label="Pet"
            value={petId}
            onChange={setPetId}
            options={[
              { value: '', label: 'All pets' },
              ...pets.map((p) => ({ value: p.id, label: p.name })),
            ]}
          />
          <Text variant="bodySm" weight="semibold">
            Show
          </Text>
          <Segments
            label="Show"
            value={status}
            onChange={setStatus}
            options={
              [
                { value: 'all', label: 'Everything' },
                { value: 'open', label: 'Still to do' },
                { value: 'done', label: 'Done' },
              ] as const
            }
          />
          <Text variant="bodySm" weight="semibold">
            Types
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {CALENDAR_ITEM_KINDS.map((k) => {
              const on = kinds.length === 0 || kinds.includes(k);
              return (
                <Pressable
                  key={k}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  onPress={() => {
                    const base = kinds.length ? kinds : [...CALENDAR_ITEM_KINDS];
                    const next = on ? base.filter((x) => x !== k) : [...base, k];
                    setKinds(
                      next.length === CALENDAR_ITEM_KINDS.length || next.length === 0 ? [] : next,
                    );
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                    minHeight: 40,
                    paddingHorizontal: 12,
                    borderRadius: 999,
                    backgroundColor: on ? kindColor(c, k).tile : c.surface,
                    borderWidth: 1,
                    borderColor: c.border,
                    opacity: on ? 1 : 0.6,
                  }}
                >
                  <View
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: 4,
                      backgroundColor: kindColor(c, k).dot,
                    }}
                  />
                  <Text variant="bodySm" weight="semibold">
                    {CALENDAR_ITEM_LABEL[k]}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Card>
      ) : null}

      <Segments
        label="View"
        value={view}
        onChange={setView}
        options={
          [
            { value: 'day', label: 'Day' },
            { value: 'week', label: 'Week' },
            { value: 'month', label: 'Month' },
          ] as const
        }
      />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Previous"
          onPress={() => {
            const d = shift(view, date, -1);
            setDate(d);
            setSelected(d);
          }}
          style={{ padding: 10 }}
        >
          <ChevronLeft size={24} color={c.text} />
        </Pressable>
        <Text
          variant="h3"
          style={{ flex: 1, textAlign: 'center' }}
          accessibilityLiveRegion="polite"
        >
          {title}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Next"
          onPress={() => {
            const d = shift(view, date, 1);
            setDate(d);
            setSelected(d);
          }}
          style={{ padding: 10 }}
        >
          <ChevronRight size={24} color={c.text} />
        </Pressable>
      </View>
      {date !== today ? (
        <Button
          title="Go to today"
          variant="ghost"
          onPress={() => {
            setDate(today);
            setSelected(today);
          }}
        />
      ) : null}
      {error ? <Alert tone="danger" title="Couldn’t load the calendar" message={error} /> : null}

      {view === 'month' ? (
        <View style={{ backgroundColor: c.surface, borderRadius: radius.xl, padding: 8 }}>
          <View style={{ flexDirection: 'row' }}>
            {DAYS.map((d) => (
              <Text
                key={d}
                variant="caption"
                tone="muted"
                weight="bold"
                style={{ flex: 1, textAlign: 'center', paddingVertical: 4 }}
              >
                {d.slice(0, 1)}
              </Text>
            ))}
          </View>
          {Array.from({ length: days / 7 }, (_, w) => (
            <View key={w} style={{ flexDirection: 'row' }}>
              {Array.from({ length: 7 }, (_, i) => addDays(start, w * 7 + i)).map((d) => {
                const list = byDay.get(d) ?? [];
                const sel = d === selected;
                return (
                  <Pressable
                    key={d}
                    accessibilityRole="button"
                    accessibilityState={{ selected: sel }}
                    accessibilityLabel={`${label(d)}, ${list.length} item${list.length === 1 ? '' : 's'}`}
                    onPress={() => setSelected(d)}
                    style={{
                      flex: 1,
                      alignItems: 'center',
                      paddingVertical: 6,
                      minHeight: 52,
                      borderRadius: radius.md,
                      backgroundColor: sel ? c.tilePeach : 'transparent',
                      opacity: d.slice(0, 7) === date.slice(0, 7) ? 1 : 0.45,
                    }}
                  >
                    <View
                      style={{
                        width: 30,
                        height: 30,
                        borderRadius: 15,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: d === today ? c.primary : 'transparent',
                      }}
                    >
                      <Text weight="semibold" style={{ color: d === today ? c.onPrimary : c.text }}>
                        {Number(d.slice(8))}
                      </Text>
                    </View>
                    <View style={{ flexDirection: 'row', gap: 2, marginTop: 2 }}>
                      {list.slice(0, 3).map((i) => (
                        <View
                          key={i.key}
                          style={{
                            width: 6,
                            height: 6,
                            borderRadius: 3,
                            backgroundColor: kindColor(c, i.kind).dot,
                          }}
                        />
                      ))}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
      ) : null}

      {visibleDays.map((d) => {
        const list = byDay.get(d) ?? [];
        return (
          <Card key={d} style={{ gap: 4 }}>
            <Text variant="h3" tone={d === today ? 'primary' : 'default'}>
              {d === today ? `Today · ${label(d)}` : label(d)}
            </Text>
            {items === null ? (
              <Text tone="muted">Loading…</Text>
            ) : list.length === 0 ? (
              <Text tone="muted">Nothing scheduled.</Text>
            ) : (
              list.map((i) => <ItemRow key={i.key} item={i} onPress={() => openItem(i)} />)
            )}
          </Card>
        );
      })}
    </ScrollView>
  );
}
