import type { Metadata } from 'next';
import Link from 'next/link';
import { ApplicationDetail } from '@/components/vet-bills/applications';
import { moneyContext } from '@/server/money-page';
import { loadOr404 } from '@/server/page-load';
import { getApplication } from '@/server/services/assistance';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'Application' };

export default async function ApplicationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { auth, me } = await requirePageUser();
  const m = await moneyContext(auth, me);
  const application = await loadOr404(id, (x) => getApplication(auth, x));
  return (
    <div className="flex flex-col gap-4">
      <Link
        href="/vet-bills/applications"
        className="text-sm font-semibold text-primary-strong hover:underline"
      >
        ← All applications
      </Link>
      <ApplicationDetail
        application={application}
        pets={m.walletPets.filter((p) => p.canManage).map((p) => ({ id: p.id, name: p.name }))}
      />
    </div>
  );
}
