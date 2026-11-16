import {
  sitterAccessSchema,
  type MemberDto,
  type PetDto,
  type SitterAccessDto,
} from '@pawpilot/shared';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { DateTimeField } from '@/components/household-ui';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { useAuth } from '@/lib/auth';
import { householdApi } from '@/lib/household';
import { petsApi } from '@/lib/pets';
import { useForm } from '@/lib/use-form';

const hoursFromNow = (n: number) =>
  new Date(Math.ceil(Date.now() / 3_600_000) * 3_600_000 + n * 3_600_000).toISOString();

/** A new sitting window for someone who already joined as a sitter, or new dates for an open one. */
export default function SitterWindowScreen() {
  const { me } = useAuth();
  const h = me!.households[0]!;
  const params = useLocalSearchParams<{ id?: string }>();
  const [sitters, setSitters] = useState<MemberDto[]>([]);
  const [pets, setPets] = useState<PetDto[]>([]);
  const [existing, setExisting] = useState<SitterAccessDto | null>(null);
  const [loaded, setLoaded] = useState(false);
  const f = useForm({
    memberId: '',
    label: '',
    startsAt: hoursFromNow(1),
    expiresAt: hoursFromNow(73),
    petIds: [] as string[],
    health: false,
    documents: false,
  });
  const { set } = f;
  useEffect(() => {
    void Promise.all([
      householdApi.members(h.id),
      petsApi.list(),
      params.id ? householdApi.sitterAccess(h.id) : Promise.resolve([]),
    ]).then(([m, p, a]) => {
      const s = m.filter((x) => x.role === 'sitter');
      setSitters(s);
      setPets(p);
      const ex = a.find((x) => x.id === params.id) ?? null;
      setExisting(ex);
      set('memberId', ex?.memberId ?? s[0]?.id ?? '');
      set('petIds', ex?.petIds ?? p.map((x) => x.id));
      if (ex) {
        set('label', ex.label ?? '');
        set('startsAt', ex.startsAt);
        set('expiresAt', ex.expiresAt);
        set('health', ex.visibleSections.health);
        set('documents', ex.visibleSections.documents);
      }
      setLoaded(true);
    });
  }, [h.id, params.id, set]);
  if (!loaded) return null;
  const v = f.values;

  return (
    <Screen edges="none">
      <Stack.Screen options={{ title: existing ? 'Change sitter access' : 'New sitting window' }} />
      {f.formError ? (
        <Alert tone={f.formError.includes('plan') ? 'warning' : 'danger'} message={f.formError} />
      ) : null}
      {!existing && sitters.length === 0 ? (
        <>
          <Text>
            Nobody has joined as a sitter yet. Invite them first — their access window is set in the
            invitation.
          </Text>
          <Button title="Invite a sitter" onPress={() => router.replace('/invite')} />
        </>
      ) : (
        <>
          {!existing ? (
            <ChoiceChips
              label="Sitter"
              options={sitters.map((s) => ({ value: s.id, label: s.name }))}
              value={v.memberId}
              onChange={(m) => set('memberId', m)}
            />
          ) : null}
          <TextField
            label="Label (optional)"
            value={v.label}
            onChangeText={(t) => set('label', t)}
            placeholder="e.g. Thanksgiving trip"
            error={f.errors.label}
          />
          {!existing ? (
            <DateTimeField
              label="Access starts"
              value={v.startsAt}
              onChange={(iso) => set('startsAt', iso)}
              error={f.errors.startsAt}
            />
          ) : null}
          <DateTimeField
            label="Access ends"
            value={v.expiresAt}
            onChange={(iso) => set('expiresAt', iso)}
            error={f.errors.expiresAt}
          />
          <View style={{ gap: 2 }}>
            <Text variant="bodySm" weight="semibold">
              Pets they look after
            </Text>
            {pets.map((p) => (
              <Checkbox
                key={p.id}
                label={p.name}
                checked={v.petIds.includes(p.id)}
                onChange={(on) =>
                  set('petIds', on ? [...v.petIds, p.id] : v.petIds.filter((x) => x !== p.id))
                }
              />
            ))}
            {f.errors.petIds ? (
              <Text variant="bodySm" tone="danger">
                {f.errors.petIds}
              </Text>
            ) : null}
          </View>
          <Checkbox
            label="Show medications and health details"
            checked={v.health}
            onChange={(b) => set('health', b)}
          />
          <Checkbox
            label="Show documents"
            checked={v.documents}
            onChange={(b) => set('documents', b)}
          />
          <Button
            title={existing ? 'Save changes' : 'Give access'}
            loading={f.pending}
            onPress={async () => {
              const body = {
                memberId: v.memberId,
                startsAt: v.startsAt,
                expiresAt: v.expiresAt,
                petIds: v.petIds,
                visibleSections: { health: v.health, documents: v.documents },
                label: v.label.trim() || null,
              };
              const r = await f.submit(existing ? null : sitterAccessSchema, () =>
                existing
                  ? householdApi.updateSitterAccess(existing.id, {
                      expiresAt: body.expiresAt,
                      petIds: body.petIds,
                      visibleSections: body.visibleSections,
                      label: body.label,
                    })
                  : householdApi.createSitterAccess(h.id, body),
              );
              if (r) router.back();
            }}
          />
        </>
      )}
    </Screen>
  );
}
