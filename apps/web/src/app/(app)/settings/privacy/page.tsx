import type { Metadata } from 'next';
import Link from 'next/link';
import { PrivacyForm } from '@/components/app/settings-forms';
import { SettingsPage } from '@/components/app/settings-page';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'Privacy' };

export default async function PrivacyPage() {
  const { me } = await requirePageUser();
  return (
    <SettingsPage title="Privacy" description="You decide how your information is used.">
      <PrivacyForm me={me} />
      <p className="mt-8 border-t border-line pt-5 text-[15px] text-muted">
        Downloading a copy of all your data and managing shared links arrive with reports and
        sharing in a later update. Read the draft{' '}
        <Link href="/privacy" className="font-semibold text-primary-strong underline">
          privacy policy
        </Link>
        .
      </p>
    </SettingsPage>
  );
}
