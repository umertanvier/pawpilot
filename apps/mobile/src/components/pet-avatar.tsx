import type { PetDto } from '@pawpilot/shared';
import { Image } from 'expo-image';
import { Cat, Dog } from 'lucide-react-native';
import { View } from 'react-native';
import { usePhotoSource } from '@/lib/pets';
import { useColors } from '@/theme';

export function PetAvatar({
  pet,
  size = 56,
  large = false,
}: {
  pet: Pick<PetDto, 'id' | 'name' | 'species' | 'hasPhoto' | 'photoVersion'>;
  size?: number;
  large?: boolean;
}) {
  const c = useColors();
  const source = usePhotoSource(pet, large);
  if (source) {
    return (
      <Image
        source={source}
        style={{ width: size, height: size, borderRadius: size / 2 }}
        contentFit="cover"
        accessibilityLabel={`Photo of ${pet.name}`}
        transition={150}
      />
    );
  }
  const Icon = pet.species === 'cat' ? Cat : Dog;
  return (
    <View
      accessibilityLabel={`${pet.name} (no photo yet)`}
      accessibilityRole="image"
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: pet.species === 'cat' ? c.tileLavender : c.tilePeach,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Icon size={size * 0.5} color={c.primaryStrong} />
    </View>
  );
}
