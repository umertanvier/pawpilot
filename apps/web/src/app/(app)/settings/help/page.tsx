import type { Metadata } from 'next';
import Link from 'next/link';
import { SettingsPage } from '@/components/app/settings-page';
import { SupportForm } from '@/components/support-form';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'Help and support' };

export default async function HelpPage() {
  const { me } = await requirePageUser();
  return (
    <SettingsPage
      title="Help and support"
      description="Ask a question, report a problem or send feedback."
    >
      <SupportForm defaultEmail={me.email} />
      <p className="mt-8 border-t border-line pt-5 text-[15px] text-muted">
        Read our{' '}
        <Link href="/privacy" className="font-semibold text-primary-strong underline">
          privacy policy
        </Link>{' '}
        and{' '}
        <Link href="/terms" className="font-semibold text-primary-strong underline">
          terms of service
        </Link>
        .
      </p>
    </SettingsPage>
  );
}
