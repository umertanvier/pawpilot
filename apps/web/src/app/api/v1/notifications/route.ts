import { notificationListSchema } from '@pawpilot/shared';
import { apiRoute } from '@/server/api';
import { listNotifications } from '@/server/services/notifications';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, req }) => {
  const q = notificationListSchema.parse(Object.fromEntries(new URL(req.url).searchParams));
  return listNotifications(auth!, q);
});
