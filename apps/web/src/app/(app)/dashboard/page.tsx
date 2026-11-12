import type { Metadata } from 'next';
import { PawPrint, Plus, Stethoscope } from 'lucide-react';
import Link from 'next/link';
import {
  PLANS,
  SAFETY_COPY,
  SPECIES_LABEL,
  formatAge,
  formatWeight,
  todayIn,
} from '@pawpilot/shared';
import { OnboardingCard } from '@/components/app/onboarding-card';
import { PetAvatar } from '@/components/pets/pet-avatar';
import { Alert } from '@/components/ui/alert';
import { ButtonLink } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { getDashboard } from '@/server/services/dashboard';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'Dashboard' };

function greeting(tz: string) {
  const hour = Number(
    new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: tz }).format(
      new Date(),
    ),
  );
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string }>;
}) {
  const { auth, me } = await requirePageUser();
  const { notice } = await searchParams;
  const dash = await getDashboard(auth);
  const household = dash.household!;
  const plan = PLANS[household.plan];
  const name = me.displayName || me.fullName.split(' ')[0] || 'there';
  const today = todayIn(me.timezone);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[15px] font-medium text-muted">{greeting(me.timezone)},</p>
          <h1 className="text-[30px] font-extrabold tracking-tight text-ink sm:text-[34px]">
            {name}
          </h1>
        </div>
        {/* Quick actions: only actions that work today are shown. */}
        <nav aria-label="Quick actions" className="flex flex-wrap gap-2">
          {dash.canAddPet && (
            <ButtonLink href="/pets/new" size="sm">
              <Plus className="size-4" aria-hidden /> Add pet
            </ButtonLink>
          )}
          <ButtonLink href="/contacts" size="sm" variant="secondary">
            <Stethoscope className="size-4" aria-hidden /> Vets and contacts
          </ButtonLink>
        </nav>
      </header>
      {notice === 'password_updated' && <Alert tone="success">Your password was updated.</Alert>}

      <OnboardingCard state={me.onboarding} />

      <section aria-labelledby="pets-title" className="flex flex-col gap-4">
        <div className="flex items-baseline justify-between">
          <h2 id="pets-title" className="text-xl font-bold tracking-tight text-ink">
            Your pets
          </h2>
          {dash.pets.length > 0 && (
            <Link
              href="/pets"
              className="text-[15px] font-semibold text-primary-strong hover:underline"
            >
              See all
            </Link>
          )}
        </div>
        {dash.pets.length === 0 ? (
          <EmptyState
            icon={<PawPrint className="size-5" aria-hidden />}
            title="Add your first pet"
            action={
              dash.canAddPet ? <ButtonLink href="/pets/new">Add a pet</ButtonLink> : undefined
            }
          >
            Start with a name and whether they’re a dog or a cat. Care tasks, reminders and records
            will build around each pet.
          </EmptyState>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2">
            {dash.pets.map((p) => {
              const facts = [
                p.breed ?? SPECIES_LABEL[p.species],
                formatAge(p, today),
                p.latestWeight ? formatWeight(p.latestWeight, me.weightUnit) : null,
              ].filter(Boolean);
              return (
                <li key={p.id}>
                  <Link
                    href={`/pets/${p.id}`}
                    className="flex items-center gap-4 rounded-xl bg-surface p-4 shadow-card hover:bg-surface-muted/60"
                  >
                    <PetAvatar pet={p} size={72} />
                    <span className="min-w-0">
                      <span className="block text-xl font-bold text-ink">{p.name}</span>
                      <span className="block text-[15px] text-muted">{facts.join(' · ')}</span>
                      {p.primaryVet ? (
                        <span className="mt-1 block truncate text-sm text-ink">
                          Vet: {p.primaryVet.name}
                        </span>
                      ) : (
                        <span className="mt-1 block text-sm text-primary-strong">Add a vet</span>
                      )}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <Card>
        <CardHeader
          title={household.name}
          description={`${household.role === 'owner' ? 'You’re the owner' : 'You’re a member'} · ${plan.name} plan · ${dash.pets.length} of ${plan.limits.maxPets} pet${plan.limits.maxPets === 1 ? '' : 's'}`}
        />
        <p className="text-[15px] text-muted">
          Reminders, care tasks, documents and expenses will appear on this page as those features
          arrive.
        </p>
      </Card>
      <p className="text-sm text-muted">{SAFETY_COPY.emergency}</p>
    </div>
  );
}
