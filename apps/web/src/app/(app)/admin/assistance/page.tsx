import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AdminDirectory } from '@/components/vet-bills/admin-directory';
import { PageHeader } from '@/components/ui/card';
import {
  adminListPrograms,
  adminListReports,
  isDirectoryEditor,
} from '@/server/services/assistance';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'Assistance directory', robots: { index: false } };

/** Directory editors only — everyone else gets the 404 page. */
export default async function AdminAssistancePage() {
  const { auth } = await requirePageUser();
  if (!(await isDirectoryEditor(auth))) notFound();
  const [programs, reports] = await Promise.all([adminListPrograms(auth), adminListReports(auth)]);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Assistance directory"
        description="Check each listing against the organization’s own website before it’s shown. Users only ever see verified listings."
      />
      <AdminDirectory programs={programs} reports={reports} />
    </div>
  );
}
