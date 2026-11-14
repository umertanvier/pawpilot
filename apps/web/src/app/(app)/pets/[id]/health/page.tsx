import type { Metadata } from 'next';
import { HeartPulse, Pill, Plus } from 'lucide-react';
import Link from 'next/link';
import {
  MED_STATUS_LABEL,
  SAFETY_COPY,
  formatDateUS,
  timelineQuerySchema,
  todayIn,
  type MedicationDto,
} from '@pawpilot/shared';
import { ProvenanceBadge, StatusPill } from '@/components/health/bits';
import { PreventivePanel } from '@/components/health/preventive-panel';
import { ReadyPanel } from '@/components/health/ready-panel';
import { TimelineView } from '@/components/health/timeline-view';
import { VaccinationsPanel } from '@/components/health/vaccinations-panel';
import { Alert } from '@/components/ui/alert';
import { ButtonLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { dateTimeIn } from '@/lib/format';
import { householdTimezone } from '@/server/services/calendar';
import { listPreventive, listVaccinations } from '@/server/services/care';
import { listContacts } from '@/server/services/contacts';
import { listDocuments } from '@/server/services/documents';
import { timeline } from '@/server/services/health';
import { listReadyToAdd } from '@/server/services/imports';
import { listMedications } from '@/server/services/medications';
import { requirePagePet } from '@/server/session';

export const metadata: Metadata = { title: 'Health' };

const TABS = [
  { key: 'timeline', label: 'Timeline' },
  { key: 'medications', label: 'Medications' },
  { key: 'vaccinations', label: 'Vaccinations' },
  { key: 'preventive', label: 'Preventive care' },
  { key: 'ready', label: 'Ready to add' },
] as const;
type Tab = (typeof TABS)[number]['key'];

export default async function HealthPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const { auth, pet } = await requirePagePet(id);
  const tab: Tab = (TABS.find((t) => t.key === sp.tab)?.key ?? 'timeline') as Tab;
  const hh = await householdTimezone(auth, pet.householdId);
  const today = todayIn(hh.timezone);

  if (!pet.permissions.viewHealth) {
    return (
      <div className="flex flex-col gap-6">
        <Link href={`/pets/${pet.id}`} className="text-[15px] font-semibold text-primary-strong">
          ← {pet.name}
        </Link>
        <Alert tone="info" title="You don’t have access to health records">
          Ask the household owner if you need to see {pet.name}’s health information.
        </Alert>
      </div>
    );
  }

  const ready = pet.permissions.editRecords ? await listReadyToAdd(auth, pet.id) : [];
  const contacts = pet.permissions.editRecords && tab !== 'ready' ? await listContacts(auth) : [];
  const documents =
    pet.permissions.editRecords && pet.permissions.viewDocuments && tab !== 'ready'
      ? (
          await listDocuments(auth, { petId: pet.id, sort: 'document_date', page: 1, pageSize: 50 })
        ).data.map((d) => ({ id: d.id, title: d.title, date: d.documentDate }))
      : [];

  let body: React.ReactNode = null;
  if (tab === 'timeline') {
    const q = timelineQuerySchema.parse({
      petId: pet.id,
      types: sp.type,
      provenance: sp.src || undefined,
      q: sp.q || undefined,
      from: sp.from || undefined,
      to: sp.to || undefined,
      limit: 500,
    });
    const entries = await timeline(auth, q);
    body = (
      <TimelineView
        petId={pet.id}
        petName={pet.name}
        entries={entries}
        canEdit={pet.permissions.editRecords}
        today={today}
        contacts={contacts}
        documents={documents}
        filters={{ type: sp.type, src: sp.src, q: sp.q, from: sp.from, to: sp.to }}
      />
    );
  } else if (tab === 'medications') {
    const meds = await listMedications(auth, { petId: pet.id });
    body = (
      <MedicationList
        meds={meds}
        petId={pet.id}
        petName={pet.name}
        canEdit={pet.permissions.editRecords}
        timezone={hh.timezone}
        today={today}
      />
    );
  } else if (tab === 'vaccinations') {
    const items = await listVaccinations(auth, pet.id);
    body = (
      <VaccinationsPanel
        petId={pet.id}
        petName={pet.name}
        species={pet.species}
        items={items}
        contacts={contacts}
        documents={documents}
        canEdit={pet.permissions.editRecords}
        today={today}
      />
    );
  } else if (tab === 'preventive') {
    const items = await listPreventive(auth, pet.id);
    body = (
      <PreventivePanel
        petId={pet.id}
        petName={pet.name}
        items={items}
        canEdit={pet.permissions.editRecords}
        canComplete={pet.permissions.completeTasks}
        timezone={hh.timezone}
        today={today}
        documents={documents}
      />
    );
  } else {
    body = <ReadyPanel items={ready} today={today} />;
  }

  return (
    <div className="flex flex-col gap-6">
      <Link href={`/pets/${pet.id}`} className="text-[15px] font-semibold text-primary-strong">
        ← {pet.name}
      </Link>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-[30px] font-extrabold tracking-tight text-ink">
            <HeartPulse className="size-7 text-primary-strong" aria-hidden />
            {pet.name}’s health
          </h1>
          <p className="max-w-[65ch] text-[15px] text-muted">{SAFETY_COPY.notVetAdvice}</p>
        </div>
      </header>
      <nav aria-label="Health sections" className="-mx-4 overflow-x-auto px-4">
        <ul className="flex min-w-max gap-1 border-b border-line">
          {TABS.filter((t) => t.key !== 'ready' || pet.permissions.editRecords).map((t) => {
            const active = t.key === tab;
            return (
              <li key={t.key}>
                <Link
                  href={`/pets/${pet.id}/health?tab=${t.key}`}
                  aria-current={active ? 'page' : undefined}
                  className={`-mb-px flex min-h-11 items-center gap-2 border-b-[3px] px-3.5 text-[15px] font-semibold ${
                    active
                      ? 'border-primary text-primary-strong'
                      : 'border-transparent text-muted hover:text-ink'
                  }`}
                >
                  {t.label}
                  {t.key === 'ready' && ready.length > 0 && (
                    <span className="rounded-full bg-primary px-2 text-xs font-bold text-on-primary">
                      {ready.length}
                    </span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      {sp.added && <Alert tone="success">Saved.</Alert>}
      {body}
    </div>
  );
}

function MedicationList({
  meds,
  petId,
  petName,
  canEdit,
  timezone,
  today,
}: {
  meds: MedicationDto[];
  petId: string;
  petName: string;
  canEdit: boolean;
  timezone: string;
  today: string;
}) {
  const active = meds.filter((m) => m.status === 'active');
  const past = meds.filter((m) => m.status !== 'active');
  const year = Number(today.slice(0, 4));
  const card = (m: MedicationDto) => (
    <li key={m.id}>
      <Link
        href={`/pets/${petId}/health/medications/${m.id}`}
        className="flex flex-col gap-1.5 rounded-xl bg-surface p-4 shadow-card hover:shadow-raised sm:flex-row sm:items-start sm:gap-4"
      >
        <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-lavender text-primary-strong">
          <Pill className="size-5" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-bold text-ink">{m.name}</span>
          <span className="block text-[15px] text-ink">{m.dosageText}</span>
          <span className="block text-[15px] text-muted">{m.frequencyText}</span>
          {m.schedule && m.status === 'active' && (
            <span className="block text-sm text-muted">
              {m.schedule.description}
              {m.nextDose ? ` · Next: ${dateTimeIn(m.nextDose, timezone, year)}` : ''}
            </span>
          )}
          {m.refillDueOn && m.status === 'active' && (
            <span className="block text-sm text-muted">
              Refill by {formatDateUS(m.refillDueOn)}
            </span>
          )}
          <span className="mt-1.5 block">
            <ProvenanceBadge provenance={m.provenance} />
          </span>
        </span>
        {m.status !== 'active' && (
          <StatusPill status={m.status === 'completed' ? 'completed' : 'cancelled'} />
        )}
      </Link>
    </li>
  );
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-[60ch] text-[15px] text-muted">
          Doses are shown exactly as written on the label. PawPilot never calculates or changes
          them.
        </p>
        {canEdit && (
          <ButtonLink href={`/pets/${petId}/health/medications/new`} size="sm">
            <Plus className="size-4" aria-hidden /> Add medication
          </ButtonLink>
        )}
      </div>
      {active.length === 0 ? (
        <EmptyState
          icon={<Pill className="size-5" aria-hidden />}
          title={`${petName} has no active medications`}
        >
          Add one to get dose reminders, or confirm a prescription from the Care Inbox.
        </EmptyState>
      ) : (
        <ul className="flex flex-col gap-3">{active.map(card)}</ul>
      )}
      {past.length > 0 && (
        <section aria-labelledby="past-meds" className="flex flex-col gap-3">
          <h2 id="past-meds" className="text-base font-bold text-ink">
            Past medications ({MED_STATUS_LABEL.completed.toLowerCase()} or{' '}
            {MED_STATUS_LABEL.discontinued.toLowerCase()})
          </h2>
          <ul className="flex flex-col gap-3">{past.map(card)}</ul>
        </section>
      )}
    </div>
  );
}
