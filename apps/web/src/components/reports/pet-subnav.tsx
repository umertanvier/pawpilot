import Link from 'next/link';

/** Back link shared by the pet's report pages. */
export function PetBackLink({ petId, petName }: { petId: string; petName: string }) {
  return (
    <Link
      href={`/pets/${petId}`}
      className="text-[15px] font-semibold text-primary-strong print:hidden"
    >
      ← {petName}
    </Link>
  );
}
