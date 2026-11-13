import { formatTimeOfDay, type CalendarItemDto } from '@pawpilot/shared';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { StatusPill, kindColor } from '@/components/health-ui';
import { Text } from '@/components/ui/text';
import { useColors } from '@/theme';

export function openItem(item: CalendarItemDto) {
  router.push({ pathname: '/calendar-item', params: { item: JSON.stringify(item) } });
}

export function ItemRow({ item, onPress }: { item: CalendarItemDto; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${item.allDay || !item.localTime ? 'All day' : formatTimeOfDay(item.localTime)}, ${item.title}${item.petName ? `, ${item.petName}` : ''}`}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 60,
        paddingVertical: 8,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <View style={{ width: 64 }}>
        <Text variant="bodySm" weight="semibold" tone="muted">
          {item.allDay || !item.localTime ? 'All day' : formatTimeOfDay(item.localTime)}
        </Text>
      </View>
      <View
        style={{
          width: 10,
          height: 10,
          borderRadius: 5,
          backgroundColor: kindColor(c, item.kind).dot,
        }}
      />
      <View style={{ flex: 1 }}>
        <Text
          weight="semibold"
          numberOfLines={1}
          style={
            item.status === 'completed' || item.status === 'skipped'
              ? { textDecorationLine: 'line-through' }
              : undefined
          }
        >
          {item.title}
        </Text>
        {item.petName || item.subtitle ? (
          <Text variant="bodySm" tone="muted" numberOfLines={1}>
            {[item.petName, item.subtitle].filter(Boolean).join(' · ')}
          </Text>
        ) : null}
      </View>
      <StatusPill status={item.status} />
    </Pressable>
  );
}
