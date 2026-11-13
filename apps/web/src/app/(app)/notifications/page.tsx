import type { Metadata } from 'next';
import { NotificationCenter } from '@/components/notifications/notification-center';
import { PageHeader } from '@/components/ui/card';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'Notifications' };

export default async function NotificationsPage() {
  await requirePageUser();
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Notifications"
        description="Reminders and updates for your household. Act on a reminder right here."
      />
      <NotificationCenter />
    </div>
  );
}
