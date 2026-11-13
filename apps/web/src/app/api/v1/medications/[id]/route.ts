import { medicationUpdateSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { deleteMedication, getMedication, updateMedication } from '@/server/services/medications';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) =>
  getMedication(auth!, parseId(params.id)),
);

export const PATCH = apiRoute(
  { auth: 'required', body: medicationUpdateSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body, params }) => updateMedication(auth!, parseId(params.id), body),
);

export const DELETE = apiRoute({ auth: 'required' }, async ({ auth, params }) => {
  await deleteMedication(auth!, parseId(params.id));
  return { ok: true };
});
