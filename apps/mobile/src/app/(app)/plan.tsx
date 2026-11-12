import { PLANS, formatBytes } from '@pawpilot/shared';
import { View } from 'react-native';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { useAuth } from '@/lib/auth';
import { radius, useColors } from '@/theme';

export default function Plan() {
  const { me } = useAuth();
  const c = useColors();
  if (!me) return null;
  const h = me.households[0]!;
  const p = PLANS[h.plan];
  const rows: [string, string][] = [
    ['Pets', p.limits.maxPets === 1 ? '1 pet' : `Up to ${p.limits.maxPets}`],
    ['Other household members', String(p.limits.maxMembers)],
    ['Document storage', formatBytes(p.limits.storageBytes)],
    ['AI document reads per month', String(p.limits.aiExtractionsPerMonth)],
    ['Assistant questions per month', String(p.limits.aiMessagesPerMonth)],
  ];
  return (
    <Screen edges="none">
      <Text variant="h2">
        {h.name} is on the {p.name} plan
      </Text>
      <Card>
        {rows.map(([k, v]) => (
          <View
            key={k}
            style={{ backgroundColor: c.surfaceMuted, borderRadius: radius.md, padding: 12 }}
          >
            <Text variant="bodySm" tone="muted">
              {k}
            </Text>
            <Text variant="h3">{v}</Text>
          </View>
        ))}
      </Card>
      <Text tone="muted">
        Upgrades, renewals and restoring purchases arrive when subscriptions launch.
      </Text>
    </Screen>
  );
}
