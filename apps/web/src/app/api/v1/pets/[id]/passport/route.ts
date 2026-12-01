import { passportUpdateSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { getPassport, passportContent, updatePassport } from '@/server/services/reports';

/** The Pet Health Passport (M14): its settings plus the passport as it reads now. */
export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) => {
  const id = parseId(params.id);
  const [passport, content] = await Promise.all([
    getPassport(auth!, id),
    passportContent(auth!, id),
  ]);
  return { ...passport, content };
});

export const PATCH = apiRoute(
  { auth: 'required', body: passportUpdateSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body, params }) => updatePassport(auth!, parseId(params.id), body),
);
