import { PLANS, SAFETY_COPY } from '@pawpilot/shared';
import { useFocusEffect } from 'expo-router';
import { Sparkles } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { OnboardingList } from '@/components/onboarding-list';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Text } from '@/components/ui/text';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { radius, useColors } from '@/theme';

function greeting(tz: string) {
  const hour = Number(
    new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: tz }).format(
      new Date(),
    ),
  );
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
}

export default function Home() {
  const { me, refreshMe } = useAuth();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [refreshing, setRefreshing] = useState(false);
  useFocusEffect(
    useCallback(() => {
      void refreshMe();
    }, [refreshMe]),
  );
  if (!me) return null;
  const h = me.households[0]!;
  const plan = PLANS[h.plan];
  return (
    <ScrollView
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={{
        padding: 16,
        paddingTop: insets.top + 16,
        gap: 20,
        paddingBottom: 40,
      }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await refreshMe();
            setRefreshing(false);
          }}
        />
      }
    >
      <View>
        <Text tone="muted" weight="medium">
          {greeting(me.timezone)},
        </Text>
        <Text variant="display">{me.displayName || me.fullName.split(' ')[0] || 'there'}</Text>
      </View>
      {me.deletionScheduledAt ? <DeletionNotice at={me.deletionScheduledAt} /> : null}
      <OnboardingList state={me.onboarding} />
      <View
        style={{
          borderWidth: 1,
          borderStyle: 'dashed',
          borderColor: c.border,
          borderRadius: radius.xl,
          padding: 20,
          gap: 10,
        }}
      >
        <View
          style={{
            width: 44,
            height: 44,
            borderRadius: radius.lg,
            backgroundColor: c.tilePeach,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Sparkles size={22} color={c.primaryStrong} />
        </View>
        <Text variant="h3">Your pets will appear here</Text>
        <Text tone="muted">
          Pet profiles, today’s care tasks and upcoming reminders arrive in the next update. Your
          account and household are ready for them.
        </Text>
      </View>
      <Card>
        <Text variant="h3">{h.name}</Text>
        <Text tone="muted">
          {h.role === 'owner' ? 'You’re the owner' : 'You’re a member'} · {plan.name} plan · up to{' '}
          {plan.limits.maxPets === 1 ? '1 pet' : `${plan.limits.maxPets} pets`}
        </Text>
      </Card>
      <Text variant="bodySm" tone="muted">
        {SAFETY_COPY.emergency}
      </Text>
    </ScrollView>
  );
}

function DeletionNotice({ at }: { at: string }) {
  const { refreshMe } = useAuth();
  const date = new Date(at).toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
  return <KeepAccount date={date} onKept={refreshMe} />;
}

function KeepAccount({ date, onKept }: { date: string; onKept: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <View style={{ gap: 10 }}>
      <Alert
        tone="warning"
        title={`Your account is scheduled for deletion on ${date}.`}
        message="Everything in households you own will be permanently deleted then."
      />
      <Button
        title="Keep my account"
        variant="secondary"
        loading={busy}
        onPress={async () => {
          setBusy(true);
          await api('/me/deletion', { method: 'DELETE' }).catch(() => {});
          await onKept();
          setBusy(false);
        }}
      />
    </View>
  );
}
