import type { Metadata } from 'next';
import { AssistanceFinder } from '@/components/vet-bills/assistance-finder';
import { moneyContext } from '@/server/money-page';
import Link from 'next/link';
import { isDirectoryEditor, listApplications } from '@/server/services/assistance';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'Find financial help' };

export default async function AssistancePage() {
  const { auth, me } = await requirePageUser();
  const m = await moneyContext(auth, me);
  const [apps, editor] = await Promise.all([
    listApplications(auth, m.household.id),
    isDirectoryEditor(auth),
  ]);
  const saved: Record<string, string> = {};
  for (const a of apps) if (a.programId && !saved[a.programId]) saved[a.programId] = a.id;
  return (
    <>
      {editor && (
        <Link
          href="/admin/assistance"
          className="text-sm font-semibold text-primary-strong underline"
        >
          Edit the directory (editors only)
        </Link>
      )}
      <AssistanceFinder
        initialZip={me.zipCode?.slice(0, 5) ?? ''}
        pets={m.pets.map((p) => ({ id: p.id, name: p.name, species: p.species }))}
        savedProgramIds={saved}
      />
    </>
  );
}
