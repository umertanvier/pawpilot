import type { Metadata } from 'next';
import { Stethoscope } from 'lucide-react';
import Link from 'next/link';
import { PLANS, formatDateUS } from '@pawpilot/shared';
import { NewPrepForm } from '@/components/reports/prep-editor';
import { PetBackLink } from '@/components/reports/pet-subnav';
import { Alert } from '@/components/ui/alert';
import { Card, CardHeader, PageHeader } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { listAppointments } from '@/server/services/care';
import { listPreps } from '@/server/services/reports';
import { requirePagePet } from '@/server/session';

export const metadata: Metadata = { title: 'Vet Visit Prep' };

export default async function VetVisitPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { auth, me, pet } = await requirePagePet(id);
  const household = me.households.find((h) => h.id === pet.householdId);
  const onPlan = household ? PLANS[household.plan].features.vetVisitPrep : false;
  const header = (
    <>
      <PetBackLink petId={pet.id} petName={pet.name} />
      <PageHeader
        title="Vet Visit Prep"
        description={`Get ready for ${pet.name}’s visit: a one-page summary of history, medications, what you’ve noticed and your questions — to read from, print or send to the clinic.`}
      />
    </>
  );
  if (!pet.permissions.viewHealth)
    return (
      <div className="flex flex-col gap-4">
        {header}
        <Alert tone="info">
          Vet Visit Prep uses health details, and you don’t have permission to see {pet.name}’s.
        </Alert>
      </div>
    );
  const [preps, appts] = await Promise.all([
    listPreps(auth, pet.id),
    listAppointments(auth, { petId: pet.id, upcoming: true }),
  ]);
  return (
    <div className="flex flex-col gap-4">
      {header}
      {!onPlan ? (
        <Alert tone="info" title="Part of the Plus and Family plans">
          Vet Visit Prep is available on the Plus and Family plans.{' '}
          {household?.role === 'owner' && (
            <Link href="/settings/subscription" className="font-semibold underline">
              See plans
            </Link>
          )}
        </Alert>
      ) : (
        pet.permissions.editRecords && (
          <Card>
            <CardHeader title="Start a new summary" />
            <NewPrepForm
              petId={pet.id}
              appointments={appts
                .filter((a) => a.kind === 'vet')
                .map((a) => ({ id: a.id, label: `${a.title} · ${formatDateUS(a.localDate)}` }))}
            />
          </Card>
        )
      )}
      <Card>
        <CardHeader title="Summaries" />
        {preps.length === 0 ? (
          <EmptyState
            icon={<Stethoscope className="size-6" aria-hidden />}
            title="No summaries yet"
          >
            {onPlan
              ? 'Start one above before the next visit.'
              : 'Summaries you make will appear here.'}
          </EmptyState>
        ) : (
          <ul className="divide-y divide-line">
            {preps.map((p) => (
              <li key={p.id}>
                <Link
                  href={`/pets/${pet.id}/vet-visit/${p.id}`}
                  className="flex flex-col py-3 hover:bg-surface-muted/50"
                >
                  <span className="font-semibold text-ink">{p.title}</span>
                  <span className="text-sm text-muted">
                    {p.appointmentLabel ?? 'Not linked to an appointment'} · updated{' '}
                    {formatDateUS(p.updatedAt.slice(0, 10))}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
