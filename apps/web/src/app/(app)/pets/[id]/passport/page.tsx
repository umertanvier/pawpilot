import type { Metadata } from 'next';
import { PLANS } from '@pawpilot/shared';
import { PassportEditor } from '@/components/reports/passport-editor';
import { PetBackLink } from '@/components/reports/pet-subnav';
import { Alert } from '@/components/ui/alert';
import { PageHeader } from '@/components/ui/card';
import { listDocuments } from '@/server/services/documents';
import { getPassport, passportContent } from '@/server/services/reports';
import { requirePagePet } from '@/server/session';

export const metadata: Metadata = { title: 'Health Passport' };

export default async function PassportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { auth, me, pet } = await requirePagePet(id);
  if (!pet.permissions.viewHealth)
    return (
      <div className="flex flex-col gap-4">
        <PetBackLink petId={pet.id} petName={pet.name} />
        <Alert tone="info" title="Not available">
          The Health Passport shows health details, and you don’t have permission to see {pet.name}
          ’s health details. Ask the owner if you need it.
        </Alert>
      </div>
    );
  const [passport, content, docs] = await Promise.all([
    getPassport(auth, pet.id),
    passportContent(auth, pet.id),
    pet.permissions.viewDocuments
      ? listDocuments(auth, { petId: pet.id, sort: 'document_date', page: 1, pageSize: 50 })
      : Promise.resolve(null),
  ]);
  const household = me.households.find((h) => h.id === pet.householdId);
  const plusReports = household ? PLANS[household.plan].features.downloadableReports : false;
  return (
    <div className="flex flex-col gap-4">
      <PetBackLink petId={pet.id} petName={pet.name} />
      <PageHeader
        title="Pet Health Passport"
        description={`A tidy summary of ${pet.name}’s health to print or share with a new vet, boarding, groomer or travel.`}
      />
      <PassportEditor
        initial={{ ...passport, content }}
        documents={(docs?.data ?? []).map((d) => ({
          id: d.id,
          title: d.title,
          date: d.documentDate,
        }))}
        plusReports={plusReports}
        isOwner={household?.role === 'owner'}
      />
    </div>
  );
}
