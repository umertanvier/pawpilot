import { CONTACT_KIND_LABEL, SAFETY_COPY } from '@pawpilot/shared';
import { Stack, router, useFocusEffect } from 'expo-router';
import { Phone } from 'lucide-react-native';
import { useCallback } from 'react';
import { ActivityIndicator, Linking, Pressable, View } from 'react-native';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { useAuth } from '@/lib/auth';
import { petsApi, useLoad } from '@/lib/pets';
import { radius, useColors } from '@/theme';

/** Household vets and contacts (Module 2). Everyone in the household can see them. */
export default function Contacts() {
  const c = useColors();
  const { me } = useAuth();
  const list = useLoad(() => petsApi.contacts());
  useFocusEffect(
    useCallback(() => {
      void list.reload();
    }, [list.reload]),
  );
  const role = me?.households[0]?.role;
  const canEdit = role === 'owner' || role === 'family';

  return (
    <Screen edges="none">
      <Stack.Screen options={{ title: 'Vets and contacts' }} />
      <Text tone="muted">
        Shared with everyone in your household, so a sitter can always reach your vet.
      </Text>
      {canEdit ? <Button title="Add a contact" onPress={() => router.push('/contact')} /> : null}
      {list.error ? (
        <Alert tone="danger" title="Couldn’t load contacts" message={list.error} />
      ) : null}
      {!list.data && !list.error ? <ActivityIndicator color={c.primary} /> : null}
      {list.data && list.data.length === 0 ? (
        <View
          style={{
            borderWidth: 1,
            borderStyle: 'dashed',
            borderColor: c.border,
            borderRadius: radius.xl,
            padding: 20,
            gap: 8,
          }}
        >
          <Text variant="h3">No contacts yet</Text>
          <Text tone="muted">Add your vet clinic and the nearest emergency vet first.</Text>
        </View>
      ) : null}
      {(list.data ?? []).map((ct) => (
        <View
          key={ct.id}
          style={{ backgroundColor: c.surface, borderRadius: radius.xl, padding: 16, gap: 4 }}
        >
          <Text variant="caption" tone="muted">
            {CONTACT_KIND_LABEL[ct.kind]}
          </Text>
          <Text variant="h3">{ct.name}</Text>
          {ct.organization ? <Text tone="muted">{ct.organization}</Text> : null}
          {[
            ct.phone && { label: ct.phone, n: ct.phone },
            ct.afterHoursPhone && {
              label: `After hours: ${ct.afterHoursPhone}`,
              n: ct.afterHoursPhone,
            },
          ]
            .filter((x): x is { label: string; n: string } => Boolean(x))
            .map((x) => (
              <Pressable
                key={x.label}
                accessibilityRole="link"
                accessibilityLabel={`Call ${ct.name}, ${x.label}`}
                onPress={() => Linking.openURL(`tel:${x.n.replace(/[^\d+]/g, '')}`)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40 }}
              >
                <Phone size={16} color={c.primaryStrong} />
                <Text tone="primary" weight="semibold">
                  {x.label}
                </Text>
              </Pressable>
            ))}
          {ct.address ? <Text variant="bodySm">{ct.address}</Text> : null}
          {ct.notes ? (
            <Text variant="bodySm" tone="muted">
              {ct.notes}
            </Text>
          ) : null}
          {canEdit ? (
            <Button
              title="Edit"
              variant="secondary"
              onPress={() => router.push({ pathname: '/contact', params: { id: ct.id } })}
              style={{ alignSelf: 'flex-start', marginTop: 6 }}
            />
          ) : null}
        </View>
      ))}
      <Text variant="bodySm" tone="muted">
        {SAFETY_COPY.emergency}
      </Text>
    </Screen>
  );
}
