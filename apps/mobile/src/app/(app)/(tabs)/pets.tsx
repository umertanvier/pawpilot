import {
  PLANS,
  SPECIES_LABEL,
  formatAge,
  formatWeight,
  todayIn,
  type PetDto,
} from '@pawpilot/shared';
import { router, useFocusEffect } from 'expo-router';
import { Stethoscope } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PetRow } from '@/components/pet-row';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { Text } from '@/components/ui/text';
import { useAuth } from '@/lib/auth';
import { petsApi, useLoad } from '@/lib/pets';
import { radius, useColors } from '@/theme';

export default function Pets() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { me } = useAuth();
  const [filter, setFilter] = useState<'active' | 'archived'>('active');
  const { data, error, loading, reload } = useLoad(() => petsApi.list(true));
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );
  if (!me) return null;
  const household = me.households[0]!;
  const plan = PLANS[household.plan];
  const active = (data ?? []).filter((p) => !p.archivedAt);
  const archived = (data ?? []).filter((p) => p.archivedAt);
  const canManage = household.role === 'owner' || household.role === 'family';
  const canAdd = canManage && active.length < plan.limits.maxPets;
  const today = todayIn(me.timezone);
  const list = filter === 'active' ? active : archived;

  return (
    <ScrollView
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={{
        padding: 16,
        paddingTop: insets.top + 16,
        gap: 16,
        paddingBottom: 40,
      }}
      refreshControl={<RefreshControl refreshing={loading && data !== null} onRefresh={reload} />}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text variant="h1">My pets</Text>
        {canAdd ? (
          <Button
            title="Add pet"
            onPress={() => router.push('/pet/new')}
            style={{ minHeight: 44 }}
          />
        ) : null}
      </View>
      <Text tone="muted">
        {active.length} of {plan.limits.maxPets} pet{plan.limits.maxPets === 1 ? '' : 's'} on the{' '}
        {plan.name} plan.
      </Text>
      {canManage && !canAdd ? (
        <Alert
          tone="info"
          title={`The ${plan.name} plan includes ${plan.limits.maxPets === 1 ? 'one pet' : `${plan.limits.maxPets} pets`}.`}
          message="Paid plans with more pets open when subscriptions launch. You can also archive a pet you no longer need to track."
        />
      ) : null}
      <ChoiceChips
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'active', label: `Active (${active.length})` },
          { value: 'archived', label: `Archived (${archived.length})` },
        ]}
      />
      {error ? <Alert tone="danger" title="Couldn’t load your pets" message={error} /> : null}
      {error ? <Button title="Try again" variant="secondary" onPress={reload} /> : null}
      {data && list.length === 0 ? (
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
          <Text variant="h3">
            {filter === 'active' ? 'Add your first pet' : 'No archived pets'}
          </Text>
          <Text tone="muted">
            {filter === 'active'
              ? 'Start with a name and whether they’re a dog or a cat. You can fill in the rest any time.'
              : 'Archived pets appear here with all their records kept.'}
          </Text>
          {filter === 'active' && canAdd ? (
            <Button title="Add a pet" onPress={() => router.push('/pet/new')} />
          ) : null}
        </View>
      ) : null}
      {list.map((p) => (
        <PetRow
          key={p.id}
          pet={p}
          unit={me.weightUnit}
          today={today}
          onPress={() => router.push({ pathname: '/pet/[id]', params: { id: p.id } })}
        />
      ))}
      <Pressable
        onPress={() => router.push('/contacts')}
        accessibilityRole="button"
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          minHeight: 44,
          alignSelf: 'flex-start',
        }}
      >
        <Stethoscope size={18} color={c.primaryStrong} />
        <Text tone="primary" weight="semibold">
          Vets and contacts
        </Text>
      </Pressable>
    </ScrollView>
  );
}
