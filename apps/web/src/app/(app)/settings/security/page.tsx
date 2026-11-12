import type { Metadata } from 'next';
import { SecurityForms } from '@/components/app/settings-forms';
import { SettingsPage } from '@/components/app/settings-page';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'Sign-in and security' };

export default async function SecurityPage() {
  const { me } = await requirePageUser();
  return (
    <SettingsPage
      title="Sign-in and security"
      description="Changes here ask you to confirm it’s you first."
    >
      <SecurityForms email={me.email} />
    </SettingsPage>
  );
}
