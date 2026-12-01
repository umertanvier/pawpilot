import type { Metadata } from 'next';
import {
  Cake,
  ClipboardList,
  FileHeart,
  Hash,
  HeartPulse,
  ListChecks,
  Megaphone,
  Siren,
  Pencil,
  Phone,
  Scale,
  Venus,
  Mars,
  HelpCircle,
} from 'lucide-react';
import Link from 'next/link';
import {
  DOCUMENT_TYPE_LABEL,
  NEUTER_LABEL,
  SAFETY_COPY,
  SPECIES_LABEL,
  formatAge,
  formatDateUS,
  formatWeight,
  todayIn,
  type ContactDto,
} from '@pawpilot/shared';
import { PetActions } from '@/components/pets/pet-actions';
import { PetAvatar } from '@/components/pets/pet-avatar';
import { PhotoUploader } from '@/components/pets/photo-uploader';
import { StatChip } from '@/components/pets/stat-chip';
import { WeightSection } from '@/components/pets/weight-section';
import { Alert } from '@/components/ui/alert';
import { ButtonLink } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { StatusChip } from '@/components/docs/status-chip';
import { listDocuments } from '@/server/services/documents';
import { listWeights } from '@/server/services/pets';
import { requirePagePet } from '@/server/session';

export const metadata: Metadata = { title: 'Pet profile' };

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  if (value === null || value === undefined || value === '') return null;
  return (
    <div className="grid grid-cols-[minmax(120px,40%)_1fr] gap-3 py-2.5">
      <dt className="text-[15px] text-muted">{label}</dt>
      <dd className="text-[15px] font-medium text-ink">{value}</dd>
    </div>
  );
}

function ToolLink({
  href,
  icon,
  title,
  children,
}: {
  href: string;
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className="flex gap-3 rounded-lg border border-line p-4 transition-colors hover:border-primary hover:bg-surface-muted/50"
    >
      <span className="mt-0.5 text-primary-strong">{icon}</span>
      <span>
        <span className="block font-semibold text-ink">{title}</span>
        <span className="block text-sm text-muted">{children}</span>
      </span>
    </Link>
  );
}

function VetCard({ title, vet }: { title: string; vet: ContactDto | null }) {
  return (
    <div className="rounded-lg bg-surface-muted p-4">
      <p className="text-sm text-muted">{title}</p>
      {vet ? (
        <>
          <p className="mt-1 font-semibold text-ink">{vet.name}</p>
          {vet.phone && (
            <a
              href={`tel:${vet.phone.replace(/[^\d+]/g, '')}`}
              className="mt-1 inline-flex min-h-10 items-center gap-1.5 font-semibold text-primary-strong hover:underline"
            >
              <Phone className="size-4" aria-hidden /> {vet.phone}
            </a>
          )}
          {vet.afterHoursPhone && (
            <p className="text-sm text-muted">After hours: {vet.afterHoursPhone}</p>
          )}
        </>
      ) : (
        <p className="mt-1 text-[15px] text-muted">Not set</p>
      )}
    </div>
  );
}

export default async function PetPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ added?: string; saved?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const { auth, me, pet } = await requirePagePet(id);
  const today = todayIn(me.timezone);
  const age = formatAge(pet, today);
  const weights = pet.permissions.viewHealth ? await listWeights(auth, pet.id) : [];
  const docs = pet.permissions.viewDocuments
    ? await listDocuments(auth, { petId: pet.id, sort: 'document_date', page: 1, pageSize: 5 })
    : null;
  const SexIcon = pet.sex === 'female' ? Venus : pet.sex === 'male' ? Mars : HelpCircle;

  return (
    <div className="flex flex-col gap-6">
      <Link href="/pets" className="text-[15px] font-semibold text-primary-strong">
        ← My pets
      </Link>
      {sp.added && (
        <Alert tone="success" title={`${pet.name} was added.`}>
          Add a photo below, or edit the profile any time.
        </Alert>
      )}
      {sp.saved && <Alert tone="success">Changes saved.</Alert>}
      {pet.archivedAt && (
        <Alert tone="info" title={`${pet.name} is archived.`}>
          Records are kept. Restore {pet.name} to see them in everyday views again.
        </Alert>
      )}

      <section
        aria-labelledby="pet-name"
        className="flex flex-col gap-5 rounded-xl bg-surface p-5 shadow-card sm:flex-row sm:items-center sm:p-7"
      >
        <PetAvatar pet={pet} size={128} large />
        <div className="flex flex-1 flex-col gap-3">
          <div>
            <h1
              id="pet-name"
              className="text-[32px] font-extrabold leading-tight tracking-tight text-ink"
            >
              {pet.name}
            </h1>
            <p className="text-[17px] text-muted">
              {pet.breed ? `${pet.breed} · ` : ''}
              {SPECIES_LABEL[pet.species]}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <StatChip icon={<SexIcon className="size-4" aria-hidden />}>
              {pet.sex === 'unknown' ? 'Sex not set' : pet.sex === 'male' ? 'Male' : 'Female'}
            </StatChip>
            {age && <StatChip icon={<Cake className="size-4" aria-hidden />}>{age}</StatChip>}
            {pet.latestWeight && (
              <StatChip icon={<Scale className="size-4" aria-hidden />}>
                {formatWeight(pet.latestWeight, me.weightUnit)}
              </StatChip>
            )}
            {pet.microchipNumber && (
              <StatChip icon={<Hash className="size-4" aria-hidden />}>Microchipped</StatChip>
            )}
          </div>
          <PhotoUploader pet={pet} />
        </div>
        <div className="flex flex-wrap gap-2 self-start sm:flex-col">
          {pet.permissions.viewHealth && (
            <ButtonLink href={`/pets/${pet.id}/health`} className="self-start">
              <HeartPulse className="size-4" aria-hidden /> Health and care
            </ButtonLink>
          )}
          {pet.permissions.editRecords && (
            <ButtonLink href={`/pets/${pet.id}/edit`} variant="secondary" className="self-start">
              <Pencil className="size-4" aria-hidden /> Edit profile
            </ButtonLink>
          )}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <Card>
          <CardHeader title="About" />
          <dl className="divide-y divide-line">
            <Row
              label="Date of birth"
              value={
                pet.dateOfBirth
                  ? formatDateUS(pet.dateOfBirth)
                  : pet.ageIsEstimated
                    ? `Estimated (${age})`
                    : null
              }
            />
            <Row label="Adopted" value={pet.adoptionDate ? formatDateUS(pet.adoptionDate) : null} />
            <Row
              label="Spayed or neutered"
              value={pet.neuterStatus === 'unknown' ? null : NEUTER_LABEL[pet.neuterStatus]}
            />
            <Row label="Color or markings" value={pet.color} />
            <Row label="Identifying features" value={pet.identifyingFeatures} />
            <Row label="Microchip" value={pet.microchipNumber} />
            {pet.permissions.viewInsurance && (
              <Row label="Insurance" value={pet.insuranceProvider} />
            )}
            {pet.permissions.viewInsurance && (
              <Row label="Policy details" value={pet.insurancePolicySummary} />
            )}
            <Row label="Notes" value={pet.customNotes} />
          </dl>
        </Card>
        <Card>
          <CardHeader title="Vets" />
          <div className="grid gap-3">
            <VetCard title="Primary vet" vet={pet.primaryVet} />
            <VetCard title="Emergency vet" vet={pet.emergencyVet} />
          </div>
          <p className="text-sm text-muted">{SAFETY_COPY.emergency}</p>
        </Card>
      </div>

      {pet.permissions.viewHealth && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader
              title="Health notes"
              description="Entered by your household. Not verified by a vet."
            />
            <dl className="divide-y divide-line">
              <Row
                label="Allergies"
                value={pet.allergies?.length ? pet.allergies.join(', ') : 'None recorded'}
              />
              <Row
                label="Sensitivities"
                value={pet.sensitivities?.length ? pet.sensitivities.join(', ') : 'None recorded'}
              />
              <Row
                label="Medical conditions"
                value={
                  pet.medicalConditions?.length ? pet.medicalConditions.join(', ') : 'None recorded'
                }
              />
              <Row label="Special care" value={pet.specialCareNotes} />
            </dl>
          </Card>
          <Card>
            <CardHeader title="Weight" />
            <WeightSection
              petId={pet.id}
              weights={weights}
              unit={me.weightUnit}
              canEdit={pet.permissions.editRecords}
              today={today}
            />
          </Card>
        </div>
      )}

      {docs && (
        <Card>
          <CardHeader
            title="Documents"
            description={
              docs.total
                ? `${docs.total} document${docs.total === 1 ? '' : 's'} for ${pet.name}.`
                : `Vet paperwork for ${pet.name} will appear here.`
            }
            action={
              pet.permissions.manageDocuments ? (
                <ButtonLink href={`/inbox?pet=${pet.id}&upload=1`} size="sm" variant="secondary">
                  Upload
                </ButtonLink>
              ) : undefined
            }
          />
          {docs.data.length > 0 && (
            <ul className="flex flex-col divide-y divide-line">
              {docs.data.map((d) => (
                <li key={d.id}>
                  <Link
                    href={`/inbox/${d.id}`}
                    className="flex items-center gap-3 py-3 hover:bg-surface-muted/50"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-ink">{d.title}</span>
                      <span className="block truncate text-sm text-muted">
                        {[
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
          )}
          {docs.total > 5 && (
            <Link
              href={`/inbox?pet=${pet.id}`}
              className="mt-3 inline-block text-[15px] font-semibold text-primary-strong hover:underline"
            >
              See all {docs.total}
            </Link>
          )}
        </Card>
      )}

      <Card aria-labelledby="tools-title">
        <h2 id="tools-title" className="mb-4 text-lg font-bold tracking-tight text-ink">
          Reports and checklists
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <ToolLink
            href={`/pets/${pet.id}/emergency-card`}
            icon={<Siren className="size-5" aria-hidden />}
            title="Emergency Pet Card"
          >
            The essentials for a sitter or an emergency vet.
          </ToolLink>
          {pet.permissions.viewHealth && (
            <ToolLink
              href={`/pets/${pet.id}/vet-visit`}
              icon={<ClipboardList className="size-5" aria-hidden />}
              title="Vet Visit Prep"
            >
              History, medications and your questions on one page.
            </ToolLink>
          )}
          {pet.permissions.viewHealth && (
            <ToolLink
              href={`/pets/${pet.id}/passport`}
              icon={<FileHeart className="size-5" aria-hidden />}
              title="Health Passport"
            >
              A health summary to print or share.
            </ToolLink>
          )}
          <ToolLink
            href={`/pets/${pet.id}/checklists`}
            icon={<ListChecks className="size-5" aria-hidden />}
            title="Life-stage checklists"
          >
            What to organize for {pet.name}’s age.
          </ToolLink>
          <ToolLink
            href={`/pets/${pet.id}/lost-pet`}
            icon={<Megaphone className="size-5" aria-hidden />}
            title="If lost"
          >
            A flyer and a link to post, ready in minutes.
          </ToolLink>
        </div>
      </Card>

      <PetActions pet={pet} />
    </div>
  );
}
