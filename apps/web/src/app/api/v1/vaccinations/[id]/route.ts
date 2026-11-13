import { vaccinationUpdateSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { deleteVaccination, getVaccination, updateVaccination } from '@/server/services/care';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) =>
  getVaccination(auth!, parseId(params.id)),
);

export const PATCH = apiRoute(
  { auth: 'required', body: vaccinationUpdateSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body, params }) => updateVaccination(auth!, parseId(params.id), body),
);

export const DELETE = apiRoute({ auth: 'required' }, async ({ auth, params }) => {
  await deleteVaccination(auth!, parseId(params.id));
  return { ok: true };
});
