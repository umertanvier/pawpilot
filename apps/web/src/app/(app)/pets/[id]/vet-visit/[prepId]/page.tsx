import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AppError, formatDateUS } from '@pawpilot/shared';
import { PrepEditor } from '@/components/reports/prep-editor';
import { PetBackLink } from '@/components/reports/pet-subnav';
import { listAppointments } from '@/server/services/care';
import { listDocuments } from '@/server/services/documents';
import { getPrep, prepCandidates, prepContent, prepLinks } from '@/server/services/reports';
import { requirePagePet } from '@/server/session';

export const metadata: Metadata = { title: 'Vet visit summary' };

export default async function PrepPage({
  params,
}: {
  params: Promise<{ id: string; prepId: string }>;
}) {
  const { id, prepId } = await params;
  const { auth, pet } = await requirePagePet(id);
  if (!/^[0-9a-f-]{36}$/i.test(prepId)) notFound();
  const loaded = await Promise.all([
    getPrep(auth, prepId),
    prepContent(auth, prepId),
    prepCandidates(auth, prepId),
    prepLinks(auth, prepId),
  ]).catch((e) => {
    if (e instanceof AppError && e.code === 'NOT_FOUND') notFound();
    throw e;
  });
  const [prep, content, candidates, shareLinks] = loaded;
  if (prep.petId !== pet.id) notFound();
  const [appts, docs] = await Promise.all([
    listAppointments(auth, { petId: pet.id }),
    pet.permissions.viewDocuments
      ? listDocuments(auth, { petId: pet.id, sort: 'document_date', page: 1, pageSize: 50 })
      : Promise.resolve(null),
  ]);
  return (
    <div className="flex flex-col gap-4">
      <PetBackLink petId={pet.id} petName={pet.name} />
      <PrepEditor
        initial={{ ...prep, content, candidates, shareLinks }}
        appointments={appts
          .filter((a) => a.kind === 'vet' && a.status !== 'cancelled')
          .map((a) => ({ id: a.id, label: `${a.title} · ${formatDateUS(a.localDate)}` }))}
        documents={(docs?.data ?? []).map((d) => ({
          id: d.id,
          title: d.title,
          date: d.documentDate,
        }))}
      />
    </div>
  );
}
