import type { Metadata } from 'next';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { PLANS, SPECIES_LABEL, formatAge, formatWeight, todayIn } from '@pawpilot/shared';
import { PetAvatar } from '@/components/pets/pet-avatar';
import { Alert } from '@/components/ui/alert';
import { ButtonLink } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { listPets } from '@/server/services/pets';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'My pets' };

export default async function PetsPage({
  searchParams,
}: {
  searchParams: Promise<{ archived?: string }>;
}) {
  const { auth, me } = await requirePageUser();
  const { archived } = await searchParams;
  const all = await listPets(auth, { includeArchived: true });
  const active = all.filter((p) => !p.archivedAt);
  const archivedPets = all.filter((p) => p.archivedAt);
  const household = me.households[0]!;
  const plan = PLANS[household.plan];
  const canAdd =
    (household.role === 'owner' || household.role === 'family') &&
    active.length < plan.limits.maxPets;
  const today = todayIn(me.timezone);
  const list = archived ? archivedPets : active;

  return (
    <>
      <PageHeader
        title="My pets"
        description={`${active.length} of ${plan.limits.maxPets} pet${plan.limits.maxPets === 1 ? '' : 's'} on the ${plan.name} plan.`}
        action={
          canAdd ? (
            <ButtonLink href="/pets/new">
              <Plus className="size-4" aria-hidden /> Add pet
            </ButtonLink>
          ) : undefined
        }
      />
      {!canAdd &&
        active.length >= plan.limits.maxPets &&
        (household.role === 'owner' || household.role === 'family') && (
          <div className="mb-6">
            <Alert
              tone="info"
              title={`The ${plan.name} plan includes ${plan.limits.maxPets === 1 ? 'one pet' : `${plan.limits.maxPets} pets`}.`}
            >
              Paid plans with more pets open when subscriptions launch. You can also archive a pet
              you no longer need to track.
            </Alert>
          </div>
        )}
      <nav aria-label="Pet list filter" className="mb-5 flex gap-2">
        <Link
          href="/pets"
          aria-current={!archived ? 'page' : undefined}
          className={`min-h-10 rounded-full px-4 py-2 text-[15px] font-semibold ${!archived ? 'bg-ink text-bg' : 'bg-surface text-ink'}`}
        >
          Active ({active.length})
        </Link>
        <Link
          href="/pets?archived=1"
          aria-current={archived ? 'page' : undefined}
          className={`min-h-10 rounded-full px-4 py-2 text-[15px] font-semibold ${archived ? 'bg-ink text-bg' : 'bg-surface text-ink'}`}
        >
          Archived ({archivedPets.length})
        </Link>
        <Link
          href="/contacts"
          className="ml-auto min-h-10 rounded-full px-4 py-2 text-[15px] font-semibold text-primary-strong hover:underline"
        >
          Vets and contacts
        </Link>
      </nav>
      {list.length === 0 ? (
        archived ? (
          <EmptyState title="No archived pets">
            Archived pets appear here with all their records kept.
          </EmptyState>
        ) : (
          <EmptyState
            title="Add your first pet"
            action={canAdd ? <ButtonLink href="/pets/new">Add a pet</ButtonLink> : undefined}
          >
            Start with a name and whether they’re a dog or a cat. You can fill in the rest any time.
          </EmptyState>
        )
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((p) => {
            const age = formatAge(p, today);
            return (
              <li key={p.id}>
                <Link
                  href={`/pets/${p.id}`}
                  className="flex h-full items-center gap-4 rounded-xl bg-surface p-4 shadow-card transition-colors hover:bg-surface-muted/60"
                >
                  <PetAvatar pet={p} size={64} />
                  <span className="min-w-0">
                    <span className="block truncate text-lg font-bold text-ink">{p.name}</span>
                    <span className="block truncate text-sm text-muted">
                      {p.breed ?? SPECIES_LABEL[p.species]}
                    </span>
                    <span className="mt-1 block text-sm text-ink">
                      {[age, p.latestWeight ? formatWeight(p.latestWeight, me.weightUnit) : null]
                        .filter(Boolean)
                        .join(' · ') || 'Add age and weight'}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
