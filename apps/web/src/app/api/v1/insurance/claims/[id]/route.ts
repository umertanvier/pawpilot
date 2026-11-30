import { claimUpdateSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { deleteClaim, getClaim, updateClaim } from '@/server/services/insurance';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) =>
  getClaim(auth!, parseId(params.id)),
);
export const PATCH = apiRoute(
  { auth: 'required', body: claimUpdateSchema },
  async ({ auth, body, params }) => updateClaim(auth!, parseId(params.id), body),
);
export const DELETE = apiRoute({ auth: 'required' }, async ({ auth, params }) => {
  await deleteClaim(auth!, parseId(params.id));
  return { ok: true };
});
