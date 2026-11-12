import type { Metadata } from 'next';
import { DeleteAccountForm } from '@/components/app/delete-account-form';
import { SettingsPage } from '@/components/app/settings-page';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'Delete account' };

export default async function DeleteAccountPage() {
  const { me } = await requirePageUser();
  const owned = me.households
    .filter((h) => h.role === 'owner')
    .map((h) => ({ id: h.id, name: h.name }));
  return (
    <SettingsPage
      title="Delete account"
      description="Permanently remove your account and the data in households you own."
    >
      <DeleteAccountForm ownedHouseholds={owned} />
    </SettingsPage>
  );
}
