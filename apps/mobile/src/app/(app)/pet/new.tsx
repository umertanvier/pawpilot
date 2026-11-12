import { Stack, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { PetForm } from '@/components/pet-form';
import { Alert } from '@/components/ui/alert';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { petsApi, useLoad } from '@/lib/pets';

export default function NewPet() {
  const contacts = useLoad(() => petsApi.contacts());
  useFocusEffect(
    useCallback(() => {
      void contacts.reload();
    }, [contacts.reload]),
  );
  return (
    <Screen edges="none">
      <Stack.Screen options={{ title: 'Add a pet' }} />
      <Text tone="muted">
        Only the name and species are needed now. Everything else can be added later.
      </Text>
      {contacts.error ? <Alert tone="danger" message={contacts.error} /> : null}
      <PetForm contacts={contacts.data ?? []} />
    </Screen>
  );
}
