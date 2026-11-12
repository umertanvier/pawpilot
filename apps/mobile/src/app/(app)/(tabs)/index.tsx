import {
  PLANS,
  SAFETY_COPY,
  todayIn,
  type DocumentListItemDto,
  type PetDto,
} from '@pawpilot/shared';
import { router, useFocusEffect } from 'expo-router';
import { PawPrint } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { OnboardingList } from '@/components/onboarding-list';
import { DocRow } from '@/components/doc-ui';
import { PetRow } from '@/components/pet-row';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Text } from '@/components/ui/text';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/pets';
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
  const dash = useLoad(() =>
    api<{
      pets: PetDto[];
      canAddPet: boolean;
      petLimit: number;
      recentDocuments: DocumentListItemDto[];
      documentsToReview: number;
      canUploadDocuments: boolean;
    }>('/dashboard'),
  );
  const reloadDash = dash.reload;
  useFocusEffect(
    useCallback(() => {
      void refreshMe();
      void reloadDash();
    }, [refreshMe, reloadDash]),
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
            await Promise.all([refreshMe(), reloadDash()]);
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
      {dash.data && dash.data.documentsToReview > 0 ? (
        <View style={{ gap: 8 }}>
          <Alert
            tone="warning"
            title={`${dash.data.documentsToReview} document${dash.data.documentsToReview === 1 ? '' : 's'} ready to review`}
            message="PawPilot read your paperwork — check the details before they’re saved."
          />
          <Button title="Review now" variant="secondary" onPress={() => router.push('/inbox')} />
        </View>
      ) : null}
      {dash.data?.canUploadDocuments ? (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Button
              title="Add a document"
              variant="secondary"
              onPress={() => router.push('/add-document')}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Button
              title="Ask the assistant"
              variant="secondary"
              onPress={() => router.push('/assistant')}
            />
          </View>
        </View>
      ) : null}
      <View style={{ gap: 12 }}>
        <View
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
        >
          <Text variant="h2">Your pets</Text>
          {dash.data && dash.data.pets.length > 0 ? (
            <Button title="See all" variant="ghost" onPress={() => router.push('/pets')} />
          ) : null}
        </View>
        {dash.error ? (
          <Alert tone="danger" title="Couldn’t load your pets" message={dash.error} />
        ) : null}
        {dash.data && dash.data.pets.length === 0 ? (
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
              <PawPrint size={22} color={c.primaryStrong} />
            </View>
            <Text variant="h3">Add your first pet</Text>
            <Text tone="muted">
              Start with a name and whether they’re a dog or a cat. You can fill in the rest any
              time.
            </Text>
            {dash.data.canAddPet ? (
              <Button title="Add a pet" onPress={() => router.push('/pet/new')} />
            ) : null}
          </View>
        ) : null}
        {(dash.data?.pets ?? []).map((p) => (
          <PetRow
            key={p.id}
            pet={p}
            unit={me.weightUnit}
            today={todayIn(me.timezone)}
            onPress={() => router.push({ pathname: '/pet/[id]', params: { id: p.id } })}
          />
        ))}
        {dash.data && dash.data.pets.length > 0 && dash.data.canAddPet ? (
          <Button
            title="Add another pet"
            variant="secondary"
            onPress={() => router.push('/pet/new')}
          />
        ) : null}
      </View>
      {dash.data && dash.data.recentDocuments.length > 0 ? (
        <View style={{ gap: 10 }}>
          <View
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
          >
            <Text variant="h2">Recent documents</Text>
            <Button title="Inbox" variant="ghost" onPress={() => router.push('/inbox')} />
          </View>
          {dash.data.recentDocuments.map((d) => (
            <DocRow
              key={d.id}
              doc={d}
              onPress={() => router.push({ pathname: '/document/[id]', params: { id: d.id } })}
            />
          ))}
        </View>
      ) : null}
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
