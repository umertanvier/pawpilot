import { notificationPrefsSchema } from '@pawpilot/shared';
import { apiRoute } from '@/server/api';
import { getPrefs, updatePrefs } from '@/server/services/notifications';

export const GET = apiRoute({ auth: 'required' }, async ({ auth }) => getPrefs(auth!));

export const PATCH = apiRoute(
  { auth: 'required', body: notificationPrefsSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body }) => updatePrefs(auth!, body),
);
