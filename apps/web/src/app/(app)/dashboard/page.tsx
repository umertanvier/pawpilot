import type { Metadata } from 'next';
import {
  CalendarDays,
  CalendarPlus,
  FileText,
  Pill,
  PawPrint,
  Plus,
  Sparkles,
  Stethoscope,
  Upload,
  Users,
  Wallet,
  HandCoins,
  Phone,
  Search,
  Siren,
} from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import {
  DOCUMENT_TYPE_LABEL,
  PLANS,
  SAFETY_COPY,
  SPECIES_LABEL,
  formatAge,
  formatDateUS,
  formatWeight,
  formatMoney,
  addDays,
  calendarQuerySchema,
  todayIn,
  zonedTimeToUtc,
} from '@pawpilot/shared';
import { TodayList } from '@/components/calendar/today-list';
import { getCalendar, householdTimezone } from '@/server/services/calendar';
import { listReadyToAdd } from '@/server/services/imports';
import { StatusChip } from '@/components/docs/status-chip';
import { OnboardingCard } from '@/components/app/onboarding-card';
import { PetAvatar } from '@/components/pets/pet-avatar';
import { Alert } from '@/components/ui/alert';
import { ButtonLink } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { getDashboard } from '@/server/services/dashboard';
import { walletSummary } from '@/server/services/expenses';
import { PendingInvitations } from '@/components/family/pending-invitations';
import { myPendingInvitations } from '@/server/services/members';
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
  if (me.households[0]?.role === 'sitter') redirect('/sitter');
  const [dash, invitations] = await Promise.all([getDashboard(auth), myPendingInvitations(auth)]);
  // The layout redirects too, but pages render in parallel with it.
  if (!dash.household) redirect('/welcome');
  const household = dash.household;
  const plan = PLANS[household.plan];
  const name = me.displayName || me.fullName.split(' ')[0] || 'there';
  const today = todayIn(me.timezone);
  const hh = await householdTimezone(auth, household.id);
  const hhToday = todayIn(hh.timezone);
  const [todayAll, ready] = dash.pets.length
    ? await Promise.all([
        getCalendar(
          auth,
          calendarQuerySchema.parse({
            from: zonedTimeToUtc(hhToday, '00:00', hh.timezone).toISOString(),
            to: zonedTimeToUtc(addDays(hhToday, 1), '00:00', hh.timezone).toISOString(),
            status: 'all',
          }),
        ),
        listReadyToAdd(auth),
      ])
    : [[], []];
  const seesMoney =
    plan.features.expenses &&
    (household.role === 'owner' || dash.pets.some((p) => p.permissions.viewExpenses));
  const money = seesMoney ? await walletSummary(auth, { householdId: household.id }) : null;
  const thisMonth = money?.byMonth.at(-1);
  const todayItems = todayAll
    .filter((i) => i.status !== 'cancelled')
    .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.localeCompare(b.start));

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
          {dash.canUploadDocuments && (
            <ButtonLink href="/inbox?upload=1" size="sm" variant="secondary">
              <Upload className="size-4" aria-hidden /> Upload document
            </ButtonLink>
          )}
          {plan.features.expenses &&
            (household.role === 'owner' || dash.pets.some((p) => p.permissions.manageExpenses)) && (
              <ButtonLink href="/wallet/expenses?new=1" size="sm" variant="secondary">
                <Wallet className="size-4" aria-hidden /> Add expense
              </ButtonLink>
            )}
          {dash.pets.some((p) => p.permissions.editRecords) && (
            <>
              <ButtonLink href="/calendar?new=1" size="sm" variant="secondary">
                <CalendarPlus className="size-4" aria-hidden /> Add appointment or reminder
              </ButtonLink>
              <ButtonLink
                href={(() => {
                  const editable = dash.pets.filter((p) => p.permissions.editRecords);
                  return editable.length === 1
                    ? `/pets/${editable[0]!.id}/health/medications/new`
                    : '/health';
                })()}
                size="sm"
                variant="secondary"
              >
                <Pill className="size-4" aria-hidden /> Add medication
              </ButtonLink>
            </>
          )}
          <ButtonLink href="/assistant" size="sm" variant="secondary">
            <Sparkles className="size-4" aria-hidden /> Ask the assistant
          </ButtonLink>
          <ButtonLink href="/search" size="sm" variant="secondary">
            <Search className="size-4" aria-hidden /> Search
          </ButtonLink>
          <ButtonLink href="/contacts" size="sm" variant="secondary">
            <Stethoscope className="size-4" aria-hidden /> Vets and contacts
          </ButtonLink>
          <ButtonLink href="/family" size="sm" variant="secondary">
            <Users className="size-4" aria-hidden /> Family &amp; caregivers
          </ButtonLink>
        </nav>
      </header>
      {notice === 'password_updated' && <Alert tone="success">Your password was updated.</Alert>}
      {notice === 'joined' && (
        <Alert tone="success">You’ve joined {household.name}. Welcome aboard.</Alert>
      )}
      <PendingInvitations invitations={invitations} />

      {dash.pets.length > 0 && (
        <section
          aria-labelledby="emergency-title"
          className="flex flex-col gap-3 rounded-xl border-2 border-danger/30 bg-surface p-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <h2 id="emergency-title" className="flex items-center gap-2 font-bold text-danger">
            <Siren className="size-5" aria-hidden /> In an emergency
          </h2>
          <div className="flex flex-wrap gap-2">
            {dash.pets.map((p) => (
              <span key={p.id} className="flex flex-wrap gap-2">
                <ButtonLink href={`/pets/${p.id}/emergency-card`} size="sm" variant="secondary">
                  {p.name}’s emergency card
                </ButtonLink>
                {p.emergencyVet?.phone && (
                  <a
                    href={`tel:${p.emergencyVet.phone.replace(/[^\d+]/g, '')}`}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-danger px-3.5 text-sm font-semibold text-white hover:opacity-90"
                  >
                    <Phone className="size-4" aria-hidden /> Call {p.emergencyVet.name}
                  </a>
                )}
              </span>
            ))}
          </div>
        </section>
      )}

      <OnboardingCard state={me.onboarding} />
      {dash.documentsToReview > 0 && (
        <Alert
          tone="warning"
          title={`${dash.documentsToReview} document${dash.documentsToReview === 1 ? '' : 's'} ready to review`}
        >
          PawPilot read {dash.documentsToReview === 1 ? 'it' : 'them'} — check the details before
          they’re saved.{' '}
          <Link href="/inbox?status=review_required" className="font-semibold underline">
            Review now
          </Link>
        </Alert>
      )}

      {dash.pets.length > 0 && (
        <Card aria-labelledby="today-title">
          <div className="mb-2 flex items-start justify-between gap-4">
            <div>
              <h2 id="today-title" className="text-lg font-bold tracking-tight text-ink">
                Today
              </h2>
              <p className="mt-1 text-[15px] text-muted">
                {todayItems.length
                  ? 'Doses, appointments and care due today.'
                  : 'Nothing scheduled today.'}
              </p>
            </div>
            <ButtonLink href="/calendar" size="sm" variant="secondary">
              <CalendarDays className="size-4" aria-hidden /> Calendar
            </ButtonLink>
          </div>
          {todayItems.length > 0 && <TodayList items={todayItems} />}
          {ready.length > 0 && (
            <p className="mt-3 text-[15px]">
              <Link
                href={`/pets/${ready[0]!.petId}/health?tab=ready`}
                className="font-semibold text-primary-strong hover:underline"
              >
                {ready.length} detail{ready.length === 1 ? '' : 's'} from confirmed documents{' '}
                {ready.length === 1 ? 'is' : 'are'} ready to add
              </Link>
            </p>
          )}
        </Card>
      )}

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

      {dash.recentDocuments.length > 0 && (
        <section aria-labelledby="docs-title" className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between">
            <h2 id="docs-title" className="text-xl font-bold tracking-tight text-ink">
              Recent documents
            </h2>
            <Link
              href="/inbox"
              className="text-[15px] font-semibold text-primary-strong hover:underline"
            >
              Care Inbox
            </Link>
          </div>
          <ul className="flex flex-col divide-y divide-line rounded-xl bg-surface shadow-card">
            {dash.recentDocuments.map((d) => (
              <li key={d.id}>
                <Link
                  href={`/inbox/${d.id}`}
                  className="flex items-center gap-3 px-4 py-3 hover:bg-surface-muted/60"
                >
                  <FileText className="size-5 shrink-0 text-muted" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-ink">{d.title}</span>
                    <span className="block truncate text-sm text-muted">
                      {[
                        d.petName,
                        d.documentType ? DOCUMENT_TYPE_LABEL[d.documentType] : null,
                        formatDateUS(d.documentDate ?? d.createdAt.slice(0, 10)),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>
                  <StatusChip status={d.status} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="money-title" className="grid gap-4 sm:grid-cols-2">
        <h2 id="money-title" className="sr-only">
          Money
        </h2>
        {money ? (
          <Link
            href="/wallet"
            className="flex flex-col gap-1 rounded-xl bg-surface p-5 shadow-card hover:bg-surface-muted/60"
          >
            <span className="flex items-center gap-2 text-sm font-semibold text-muted">
              <Wallet className="size-4" aria-hidden /> Pet Wallet
            </span>
            <span className="tabular text-2xl font-extrabold text-ink">
              {formatMoney(thisMonth?.actualCents ?? 0)}
            </span>
            <span className="text-[15px] text-muted">
              spent this month · {formatMoney(money.actualCents, 'USD', { whole: true })} in the
              last 12 months
            </span>
          </Link>
        ) : (
          household.role === 'owner' && (
            <Link
              href="/wallet"
              className="flex flex-col gap-1 rounded-xl bg-surface p-5 shadow-card hover:bg-surface-muted/60"
            >
              <span className="flex items-center gap-2 text-sm font-semibold text-muted">
                <Wallet className="size-4" aria-hidden /> Pet Wallet
              </span>
              <span className="text-[15px] text-ink">
                Track what your pets cost — available on the Plus and Family plans.
              </span>
            </Link>
          )
        )}
        <Link
          href="/vet-bills"
          className="flex flex-col gap-1 rounded-xl bg-surface p-5 shadow-card hover:bg-surface-muted/60"
        >
          <span className="flex items-center gap-2 text-sm font-semibold text-muted">
            <HandCoins className="size-4" aria-hidden /> Vet Bill Rescue
          </span>
          <span className="text-[15px] text-ink">
            Facing a big vet bill? Understand the estimate, compare quotes and find financial help
            near you.
          </span>
        </Link>
      </section>

      <Card>
        <CardHeader
          title={household.name}
          description={`${household.role === 'owner' ? 'You’re the owner' : 'You’re a member'} · ${plan.name} plan · ${dash.pets.length} of ${plan.limits.maxPets} pet${plan.limits.maxPets === 1 ? '' : 's'}`}
        />
        <p className="text-[15px] text-muted">
          <Link
            href="/settings/household"
            className="font-semibold text-primary-strong hover:underline"
          >
            Household settings
          </Link>{' '}
          ·{' '}
          <Link
            href="/settings/subscription"
            className="font-semibold text-primary-strong hover:underline"
          >
            Plan
          </Link>
        </p>
      </Card>
      <p className="text-sm text-muted">{SAFETY_COPY.emergency}</p>
    </div>
  );
}
