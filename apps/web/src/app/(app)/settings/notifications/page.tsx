import type { Metadata } from 'next';
import { SettingsPage } from '@/components/app/settings-page';
import { NotificationSettings } from '@/components/notifications/notification-settings';
import { getPrefs, listDevices, listFeeds } from '@/server/services/notifications';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'Notification settings' };

export default async function NotificationSettingsPage() {
  const { auth, me } = await requirePageUser();
  const household = me.households[0]!;
  const [prefs, devices, feeds] = await Promise.all([
    getPrefs(auth),
    listDevices(auth),
    listFeeds(auth),
  ]);
  return (
    <SettingsPage
      title="Notifications"
      description="Choose how PawPilot reminds you. Changes save as you make them."
    >
      <NotificationSettings
        initial={prefs}
        devices={devices}
        feeds={feeds.filter((f) => f.householdId === household.id)}
        householdId={household.id}
      />
    </SettingsPage>
  );
}
