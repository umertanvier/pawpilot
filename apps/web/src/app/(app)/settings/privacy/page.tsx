import type { Metadata } from 'next';
import Link from 'next/link';
import { PrivacyForm } from '@/components/app/settings-forms';
import { SettingsPage } from '@/components/app/settings-page';
import { DataExportCard, ShareLinksOverview } from '@/components/reports/privacy-data';
import { listAllShareLinks } from '@/server/services/reports';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'Privacy' };

export default async function PrivacyPage() {
  const { auth, me } = await requirePageUser();
  const links = await listAllShareLinks(auth);
  return (
    <SettingsPage title="Privacy" description="You decide how your information is used.">
      <PrivacyForm me={me} />
      <div className="mt-8 flex flex-col gap-6">
        <ShareLinksOverview initial={links} />
        <DataExportCard />
      </div>
      <p className="mt-8 border-t border-line pt-5 text-[15px] text-muted">
        Read the{' '}
        <Link href="/help/privacy-and-data" className="font-semibold text-primary-strong underline">
          privacy help article
        </Link>{' '}
        and the draft{' '}
        <Link href="/privacy" className="font-semibold text-primary-strong underline">
          privacy policy
        </Link>
        .
      </p>
    </SettingsPage>
  );
}
