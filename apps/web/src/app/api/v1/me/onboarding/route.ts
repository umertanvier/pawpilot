import { onboardingUpdateSchema } from '@pawpilot/shared';
import { apiRoute } from '@/server/api';
import { updateOnboarding } from '@/server/services/profile';

export const PATCH = apiRoute(
  { auth: 'required', body: onboardingUpdateSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body }) => updateOnboarding(auth!, body),
);
