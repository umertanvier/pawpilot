import { updateProfileSchema } from '@pawpilot/shared';
import { apiRoute } from '@/server/api';
import { getMe, updateProfile } from '@/server/services/profile';

export const GET = apiRoute({ auth: 'required' }, async ({ auth }) => getMe(auth!));

export const PATCH = apiRoute(
  { auth: 'required', body: updateProfileSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body }) => updateProfile(auth!, body),
);
