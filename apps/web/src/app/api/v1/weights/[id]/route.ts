import { weightInputSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { deleteWeight, updateWeight } from '@/server/services/pets';

export const PATCH = apiRoute(
  { auth: 'required', body: weightInputSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body, params }) => updateWeight(auth!, parseId(params.id), body),
);

export const DELETE = apiRoute({ auth: 'required' }, async ({ auth, params }) => {
  await deleteWeight(auth!, parseId(params.id));
  return { ok: true };
});
