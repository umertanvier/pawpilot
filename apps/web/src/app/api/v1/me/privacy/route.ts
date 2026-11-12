import { privacyPrefsSchema } from '@pawpilot/shared';
import { apiRoute } from '@/server/api';
import { updatePrivacy } from '@/server/services/profile';

export const PATCH = apiRoute(
  { auth: 'required', body: privacyPrefsSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body }) => updatePrivacy(auth!, body),
);
