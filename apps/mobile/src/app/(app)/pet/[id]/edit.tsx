import { Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { ActivityIndicator } from 'react-native';
import { PetForm } from '@/components/pet-form';
import { Alert } from '@/components/ui/alert';
import { Screen } from '@/components/ui/screen';
import { petsApi, useLoad } from '@/lib/pets';

export default function EditPet() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const pet = useLoad(() => petsApi.get(id), [id]);
  const contacts = useLoad(() => petsApi.contacts());
  useFocusEffect(
    useCallback(() => {
      void contacts.reload();
    }, [contacts.reload]),
  );
  return (
    <Screen edges="none">
      <Stack.Screen options={{ title: pet.data ? `Edit ${pet.data.name}` : 'Edit pet' }} />
      {pet.error ? <Alert tone="danger" message={pet.error} /> : null}
      {pet.data ? (
        <PetForm pet={pet.data} contacts={contacts.data ?? []} />
      ) : !pet.error ? (
        <ActivityIndicator />
      ) : null}
    </Screen>
  );
}
