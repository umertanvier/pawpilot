import { SPECIES_LABEL, formatAge, formatWeight, type PetDto } from '@pawpilot/shared';
import { Pressable, View } from 'react-native';
import { radius, useColors } from '@/theme';
import { PetAvatar } from './pet-avatar';
import { Text } from './ui/text';

export function PetRow({
  pet,
  onPress,
  unit,
  today,
}: {
  pet: PetDto;
  onPress: () => void;
  unit: 'lb' | 'kg';
  today: string;
}) {
  const c = useColors();
  const facts = [
    pet.breed ?? SPECIES_LABEL[pet.species],
    formatAge(pet, today),
    pet.latestWeight ? formatWeight(pet.latestWeight, unit) : null,
  ].filter(Boolean);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${pet.name}, ${facts.join(', ')}`}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 14,
        backgroundColor: c.surface,
        borderRadius: radius.xl,
        padding: 14,
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <PetAvatar pet={pet} size={64} />
      <View style={{ flex: 1 }}>
        <Text variant="h3">{pet.name}</Text>
        <Text variant="bodySm" tone="muted">
          {facts.join(' · ')}
        </Text>
        {pet.primaryVet ? <Text variant="bodySm">Vet: {pet.primaryVet.name}</Text> : null}
      </View>
    </Pressable>
  );
}
