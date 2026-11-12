import { petDeleteSchema, petUpdateSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { deletePet, getPet, updatePet } from '@/server/services/pets';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) =>
  getPet(auth!, parseId(params.id)),
);

export const PATCH = apiRoute(
  { auth: 'required', body: petUpdateSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body, params }) => updatePet(auth!, parseId(params.id), body),
);

/** Permanent delete; the body must repeat the pet's name. */
export const DELETE = apiRoute(
  { auth: 'required', body: petDeleteSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body, params }) => {
    await deletePet(auth!, parseId(params.id), body.confirmName);
    return { ok: true };
  },
);
