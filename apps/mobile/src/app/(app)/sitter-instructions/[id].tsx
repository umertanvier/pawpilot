import { sitterInstructionsSchema } from '@pawpilot/shared';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { errorMessage } from '@/lib/api';
import { householdApi } from '@/lib/household';
import { useForm } from '@/lib/use-form';

type Key =
  'feeding' | 'medication' | 'careNotes' | 'emergencyNotes' | 'houseNotes' | 'ownerContact';
const FIELDS: { key: Key; label: string; hint: string }[] = [
  { key: 'feeding', label: 'Feeding', hint: 'What, how much, when, and where the food is.' },
  {
    key: 'medication',
    label: 'Medication',
    hint: 'How to give each one. Medications are also listed automatically when health access is on.',
  },
  {
    key: 'careNotes',
    label: 'Daily routine and quirks',
    hint: 'Walks, litter, play, what they’re scared of, what calms them.',
  },
  {
    key: 'emergencyNotes',
    label: 'If something goes wrong',
    hint: 'Who to call first, where the carrier is, the nearest emergency vet.',
  },
  { key: 'houseNotes', label: 'House notes', hint: 'Keys, alarm, Wi-Fi, where things are.' },
  {
    key: 'ownerContact',
    label: 'How to reach you',
    hint: 'Phone, messaging app, the time zone you’ll be in.',
  },
];

export default function SitterInstructionsScreen() {
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const f = useForm({
    feeding: '',
    medication: '',
    careNotes: '',
    emergencyNotes: '',
    houseNotes: '',
    ownerContact: '',
  });
  const { set } = f;
  useEffect(() => {
    householdApi
      .instructions(id)
      .then((i) => {
        for (const x of FIELDS) set(x.key, i[x.key] ?? '');
        setLoaded(true);
      })
      .catch((e) => setLoadError(errorMessage(e)));
  }, [id, set]);
  return (
    <Screen edges="none">
      <Stack.Screen
        options={{ title: name ? `Instructions for ${name}` : 'Sitter instructions' }}
      />
      <Text tone="muted">Written once, shown to the sitter the moment their access opens.</Text>
      {loadError ? <Alert tone="danger" message={loadError} /> : null}
      {f.formError ? <Alert tone="danger" message={f.formError} /> : null}
      {!loaded && !loadError ? <Text tone="muted">Loading…</Text> : null}
      {loaded
        ? FIELDS.map((x) => (
            <TextField
              key={x.key}
              label={x.label}
              hint={x.hint}
              value={f.values[x.key]}
              onChangeText={(t) => set(x.key, t)}
              multiline
              style={{ minHeight: 88 }}
              placeholder={x.hint}
              error={f.errors[x.key]}
            />
          ))
        : null}
      {loaded ? (
        <Button
          title="Save instructions"
          loading={f.pending}
          onPress={async () => {
            const body: Record<string, string | null> = {};
            for (const x of FIELDS) body[x.key] = f.values[x.key].trim() || null;
            const r = await f.submit(null, () =>
              householdApi.saveInstructions(id, sitterInstructionsSchema.parse(body)),
            );
            if (r) router.back();
          }}
        />
      ) : null}
    </Screen>
  );
}
