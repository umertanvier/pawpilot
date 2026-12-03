import {
  PLANS,
  SAFETY_COPY,
  addDays,
  todayIn,
  zonedTimeToUtc,
  type CalendarItemDto,
  type DocumentListItemDto,
  type PetDto,
} from '@pawpilot/shared';
import { router, useFocusEffect } from 'expo-router';
import { Bell, PawPrint } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Linking, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ItemRow, openItem } from '@/components/calendar-ui';
import { OnboardingList } from '@/components/onboarding-list';
import { DocRow } from '@/components/doc-ui';
import { PetRow } from '@/components/pet-row';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Text } from '@/components/ui/text';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { healthApi } from '@/lib/health';
import { householdApi } from '@/lib/household';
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
  const [todayItems, setTodayItems] = useState<CalendarItemDto[] | null>(null);
  const [unread, setUnread] = useState(0);
  const [readyCount, setReadyCount] = useState(0);
  const [readyPet, setReadyPet] = useState<string | null>(null);
  const [invites, setInvites] = useState(0);
  const [billingIssue, setBillingIssue] = useState<string | null>(null);
  const tz = me?.households[0]?.timezone ?? me?.timezone ?? 'America/New_York';
  const loadToday = useCallback(async () => {
    const day = todayIn(tz);
    if (me?.households[0]?.role === 'owner')
      void api<{ billingIssue: boolean; summary: string }>('/subscription')
        .then((sub) => setBillingIssue(sub.billingIssue ? sub.summary : null))
        .catch(() => {});
    const [items, n, ready, inv] = await Promise.all([
      healthApi
        .calendar({
          from: zonedTimeToUtc(day, '00:00', tz).toISOString(),
          to: zonedTimeToUtc(addDays(day, 1), '00:00', tz).toISOString(),
          status: 'all',
        })
        .catch(() => [] as CalendarItemDto[]),
      healthApi.unread().catch(() => 0),
      healthApi.ready().catch(() => []),
      householdApi.mine().catch(() => []),
    ]);
    setInvites(inv.length);
    setTodayItems(
      items.filter((i) => i.status !== 'cancelled').sort((a, b) => a.start.localeCompare(b.start)),
    );
    setUnread(n);
    setReadyCount(ready.length);
    setReadyPet(ready[0]?.petId ?? null);
  }, [tz, me]);
  useFocusEffect(
    useCallback(() => {
      void refreshMe();
      void reloadDash();
      void loadToday();
    }, [refreshMe, reloadDash, loadToday]),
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
            await Promise.all([refreshMe(), reloadDash(), loadToday()]);
            setRefreshing(false);
          }}
        />
      }
    >
      <View
        style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' }}
      >
        <View style={{ flex: 1 }}>
          <Text tone="muted" weight="medium">
            {greeting(me.timezone)},
          </Text>
          <Text variant="display">{me.displayName || me.fullName.split(' ')[0] || 'there'}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={unread ? `Notifications, ${unread} unread` : 'Notifications'}
          onPress={() => router.push('/notifications')}
          hitSlop={8}
          style={{ padding: 10 }}
        >
          <Bell size={26} color={c.text} />
          {unread ? (
            <View
              style={{
                position: 'absolute',
                top: 4,
                right: 4,
                minWidth: 18,
                height: 18,
                borderRadius: 9,
                backgroundColor: c.danger,
                alignItems: 'center',
                justifyContent: 'center',
                paddingHorizontal: 4,
              }}
            >
              <Text
                variant="caption"
                weight="bold"
                style={{ color: '#FFFFFF', fontSize: 11, lineHeight: 14 }}
              >
                {unread > 99 ? '99+' : unread}
              </Text>
            </View>
          ) : null}
        </Pressable>
      </View>
      {me.deletionScheduledAt ? <DeletionNotice at={me.deletionScheduledAt} /> : null}
      <OnboardingList state={me.onboarding} />
      {invites > 0 ? (
        <View style={{ gap: 8 }}>
          <Alert
            tone="info"
            title={`You’ve been invited to ${invites === 1 ? 'a household' : `${invites} households`}`}
            message="Someone wants your help caring for their pets."
          />
          <Button
            title="See the invitation"
            variant="secondary"
            onPress={() => router.push('/invitations')}
          />
        </View>
      ) : null}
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
      {billingIssue ? (
        <Pressable accessibilityRole="button" onPress={() => router.push('/plan')}>
          <Alert
            tone="warning"
            title="Payment problem"
            message={`${billingIssue} Tap to fix it.`}
          />
        </Pressable>
      ) : null}
      {dash.data && dash.data.pets.length > 0 ? (
        <Card style={{ gap: 8, borderWidth: 2, borderColor: c.danger }}>
          <Text variant="h3" accessibilityRole="header" style={{ color: c.danger }}>
            In an emergency
          </Text>
          {dash.data.pets.map((p) => (
            <View key={p.id} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <View style={{ flexGrow: 1 }}>
                <Button
                  title={`${p.name}’s emergency card`}
                  variant="secondary"
                  onPress={() =>
                    router.push({ pathname: '/pet/[id]/emergency-card', params: { id: p.id } })
                  }
                />
              </View>
              {p.emergencyVet?.phone ? (
                <View style={{ flexGrow: 1 }}>
                  <Button
                    title={`Call ${p.emergencyVet.name}`}
                    variant="danger"
                    onPress={() =>
                      void Linking.openURL(`tel:${p.emergencyVet!.phone!.replace(/[^\d+]/g, '')}`)
                    }
                  />
                </View>
              ) : null}
            </View>
          ))}
        </Card>
      ) : null}
      {dash.data && dash.data.pets.length > 0 ? (
        <Card style={{ gap: 4 }}>
          <View
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
          >
            <Text variant="h2">Today</Text>
            <Button title="Calendar" variant="ghost" onPress={() => router.push('/calendar')} />
          </View>
          {todayItems === null ? (
            <Text tone="muted">Loading…</Text>
          ) : todayItems.length === 0 ? (
            <Text tone="muted">Nothing scheduled today.</Text>
          ) : (
            todayItems.map((i) => <ItemRow key={i.key} item={i} onPress={() => openItem(i)} />)
          )}
          {readyCount > 0 ? (
            <Button
              title={`${readyCount} detail${readyCount === 1 ? '' : 's'} ready to add from documents`}
              variant="ghost"
              onPress={() =>
                router.push({
                  pathname: '/pet/[id]/health',
                  params: { id: readyPet!, tab: 'ready' },
                })
              }
            />
          ) : null}
        </Card>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {dash.data?.canUploadDocuments ? (
          <View style={{ flex: 1 }}>
            <Button
              title="Add a document"
              variant="secondary"
              onPress={() => router.push('/add-document')}
            />
          </View>
        ) : null}
        <View style={{ flex: 1 }}>
          <Button
            title="Ask the assistant"
            variant="secondary"
            onPress={() => router.push('/assistant')}
          />
        </View>
      </View>
      <Button title="Search" variant="ghost" onPress={() => router.push('/search')} />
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
      {h.role !== 'sitter' ? (
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Pressable
            style={{ flex: 1 }}
            accessibilityRole="button"
            accessibilityLabel="Pet Wallet: expenses, insurance and forecast"
            onPress={() => router.push('/wallet')}
          >
            <Card style={{ gap: 4 }}>
              <Text weight="bold">Pet Wallet</Text>
              <Text variant="bodySm" tone="muted">
                What your pets cost
              </Text>
            </Card>
          </Pressable>
          <Pressable
            style={{ flex: 1 }}
            accessibilityRole="button"
            accessibilityLabel="Vet Bill Rescue: understand bills and find financial help"
            onPress={() => router.push('/vet-bills')}
          >
            <Card style={{ gap: 4 }}>
              <Text weight="bold">Vet Bill Rescue</Text>
              <Text variant="bodySm" tone="muted">
                Bills explained, help nearby
              </Text>
            </Card>
          </Pressable>
        </View>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${h.name}: family and caregivers`}
        onPress={() => router.push('/family')}
      >
        <Card>
          <Text variant="h3">{h.name}</Text>
          <Text tone="muted">
            {h.role === 'owner' ? 'You’re the owner' : 'You’re a member'} · {plan.name} plan · up to{' '}
            {plan.limits.maxPets === 1 ? '1 pet' : `${plan.limits.maxPets} pets`}
          </Text>
          <Text tone="primary" weight="semibold">
            Family & caregivers
          </Text>
        </Card>
      </Pressable>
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
