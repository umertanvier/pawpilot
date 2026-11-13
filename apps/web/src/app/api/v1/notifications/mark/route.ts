import { notificationMarkSchema } from '@pawpilot/shared';
import { apiRoute } from '@/server/api';
import { markNotifications } from '@/server/services/notifications';

export const POST = apiRoute(
  { auth: 'required', body: notificationMarkSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body }) => markNotifications(auth!, body),
);
