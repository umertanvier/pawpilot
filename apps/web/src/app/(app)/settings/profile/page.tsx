import type { Metadata } from 'next';
import { ProfileForm } from '@/components/app/settings-forms';
import { SettingsPage } from '@/components/app/settings-page';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'Profile' };

export default async function ProfilePage() {
  const { me } = await requirePageUser();
  return (
    <SettingsPage
      title="Profile"
      description="How you appear to your household, and your local settings."
    >
      <ProfileForm me={me} />
    </SettingsPage>
  );
}
