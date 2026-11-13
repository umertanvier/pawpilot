import type { Metadata } from 'next';
import { ChevronRight, HeartPulse } from 'lucide-react';
import Link from 'next/link';
import { SAFETY_COPY } from '@pawpilot/shared';
import { PetAvatar } from '@/components/pets/pet-avatar';
import { ButtonLink } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { listReadyToAdd } from '@/server/services/imports';
import { listMedications } from '@/server/services/medications';
import { listPets } from '@/server/services/pets';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'Health' };

/** Health records live with each pet; this page is the way in. */
export default async function HealthIndexPage() {
  const { auth } = await requirePageUser();
  const pets = (await listPets(auth)).filter((p) => p.permissions.viewHealth);
  const [ready, meds] = await Promise.all([
    listReadyToAdd(auth),
    listMedications(auth, { status: 'active' }),
  ]);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Health" description={SAFETY_COPY.notVetAdvice} />
      {pets.length === 0 ? (
        <EmptyState
          icon={<HeartPulse className="size-5" aria-hidden />}
          title="No health records you can see yet"
          action={<ButtonLink href="/pets/new">Add a pet</ButtonLink>}
        >
          Add a pet to keep its timeline, medications, vaccinations and preventive care in one
          place.
        </EmptyState>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {pets.map((p) => {
            const r = ready.filter((i) => i.petId === p.id).length;
            const m = meds.filter((x) => x.petId === p.id).length;
            return (
              <li key={p.id}>
                <Link
                  href={`/pets/${p.id}/health`}
                  className="flex items-center gap-4 rounded-xl bg-surface p-4 shadow-card hover:shadow-raised"
                >
                  <PetAvatar pet={p} size={56} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-lg font-bold text-ink">{p.name}</span>
                    <span className="block text-[15px] text-muted">
                      {m ? `${m} active medication${m === 1 ? '' : 's'}` : 'No active medications'}
                    </span>
                    {r > 0 && p.permissions.editRecords && (
                      <span className="mt-1 inline-block rounded-full bg-primary px-2.5 py-0.5 text-xs font-bold text-on-primary">
                        {r} ready to add
                      </span>
                    )}
                  </span>
                  <ChevronRight className="size-5 text-muted" aria-hidden />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
