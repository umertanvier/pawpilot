import {
  CONTACT_KINDS,
  CONTACT_KIND_LABEL,
  contactInputSchema,
  type ContactKind,
} from '@pawpilot/shared';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert as RNAlert } from 'react-native';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { errorMessage } from '@/lib/api';
import { petsApi } from '@/lib/pets';
import { useForm } from '@/lib/use-form';

const EMPTY = {
  kind: 'vet_clinic' as ContactKind,
  name: '',
  organization: '',
  phone: '',
  afterHoursPhone: '',
  email: '',
  website: '',
  address: '',
  notes: '',
};

/** Add or edit a vet / contact (Module 2). `?id=` edits an existing contact. */
export default function ContactScreen() {
  const { id, kind } = useLocalSearchParams<{ id?: string; kind?: ContactKind }>();
  const f = useForm({ ...EMPTY, kind: kind && CONTACT_KINDS.includes(kind) ? kind : EMPTY.kind });
  const [loadError, setLoadError] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const { set } = f;

  useEffect(() => {
    if (!id) return;
    petsApi
      .contacts()
      .then((list) => {
        const found = list.find((x) => x.id === id);
        if (!found) return setLoadError('That contact no longer exists.');
        (Object.keys(EMPTY) as (keyof typeof EMPTY)[]).forEach((k) =>
          set(k, (found[k] ?? '') as never),
        );
      })
      .catch((e) => setLoadError(errorMessage(e)));
  }, [id, set]);

  const v = f.values;
  return (
    <Screen edges="none">
      <Stack.Screen options={{ title: id ? 'Edit contact' : 'Add a contact' }} />
      {loadError ? <Alert tone="danger" message={loadError} /> : null}
      {f.formError ? <Alert tone="danger" message={f.formError} /> : null}
      <Card>
        <ChoiceChips
          label="Type"
          value={v.kind}
          onChange={(k) => f.set('kind', k)}
          options={CONTACT_KINDS.map((k) => ({ value: k, label: CONTACT_KIND_LABEL[k] }))}
        />
        <TextField
          label="Name"
          value={v.name}
          onChangeText={(t) => f.set('name', t)}
          error={f.errors.name}
        />
        <TextField
          label="Practice or company (optional)"
          value={v.organization}
          onChangeText={(t) => f.set('organization', t)}
          error={f.errors.organization}
        />
        <TextField
          label="Phone (optional)"
          value={v.phone}
          keyboardType="phone-pad"
          textContentType="telephoneNumber"
          onChangeText={(t) => f.set('phone', t)}
          error={f.errors.phone}
        />
        <TextField
          label="After-hours phone (optional)"
          value={v.afterHoursPhone}
          keyboardType="phone-pad"
          onChangeText={(t) => f.set('afterHoursPhone', t)}
          error={f.errors.afterHoursPhone}
        />
        <TextField
          label="Email (optional)"
          value={v.email}
          keyboardType="email-address"
          autoCapitalize="none"
          onChangeText={(t) => f.set('email', t)}
          error={f.errors.email}
        />
        <TextField
          label="Website (optional)"
          value={v.website}
          keyboardType="url"
          autoCapitalize="none"
          placeholder="https://"
          onChangeText={(t) => f.set('website', t)}
          error={f.errors.website}
        />
        <TextField
          label="Address (optional)"
          value={v.address}
          multiline
          onChangeText={(t) => f.set('address', t)}
          error={f.errors.address}
        />
        <TextField
          label="Notes (optional)"
          value={v.notes}
          multiline
          onChangeText={(t) => f.set('notes', t)}
          error={f.errors.notes}
        />
      </Card>
      <Button
        title={id ? 'Save contact' : 'Add contact'}
        loading={f.pending}
        onPress={async () => {
          const saved = await f.submit(contactInputSchema, (input) =>
            petsApi.saveContact(input, id),
          );
          if (saved) router.back();
        }}
      />
      {id ? (
        <Button
          title="Delete contact"
          variant="ghost"
          loading={removing}
          onPress={() =>
            RNAlert.alert(
              'Delete this contact?',
              'Pets that use it as their vet will show “Not set”.',
              [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Delete',
                  style: 'destructive',
                  onPress: async () => {
                    setRemoving(true);
                    try {
                      await petsApi.deleteContact(id);
                      router.back();
                    } catch (e) {
                      f.setFormError(errorMessage(e));
                    } finally {
                      setRemoving(false);
                    }
                  },
                },
              ],
            )
          }
        />
      ) : null}
    </Screen>
  );
}
