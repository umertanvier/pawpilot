import { Cat, Dog } from 'lucide-react';
import type { PetDto } from '@pawpilot/shared';

/** Pet photo (served privately through our API) or a friendly species placeholder. */
export function PetAvatar({
  pet,
  size = 56,
  large = false,
}: {
  pet: Pick<PetDto, 'id' | 'name' | 'species' | 'hasPhoto' | 'photoVersion'>;
  size?: number;
  large?: boolean;
}) {
  if (pet.hasPhoto) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- private, auth-checked image endpoint; next/image can't forward the session
      <img
        src={`/api/v1/pets/${pet.id}/photo?${large ? 'size=large&' : ''}v=${pet.photoVersion}`}
        alt={`Photo of ${pet.name}`}
        width={size}
        height={size}
        className="shrink-0 rounded-full object-cover ring-2 ring-surface"
        style={{ width: size, height: size }}
      />
    );
  }
  const Icon = pet.species === 'cat' ? Cat : Dog;
  return (
    <span
      role="img"
      aria-label={`${pet.name} (no photo yet)`}
      className={`grid shrink-0 place-items-center rounded-full ${pet.species === 'cat' ? 'bg-lavender' : 'bg-peach'} text-primary-strong`}
      style={{ width: size, height: size }}
    >
      <Icon style={{ width: size * 0.5, height: size * 0.5 }} aria-hidden />
    </span>
  );
}
