import { estimateUpdateSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { deleteEstimate, getEstimate, updateEstimate } from '@/server/services/vet-bills';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) =>
  getEstimate(auth!, parseId(params.id)),
);
export const PATCH = apiRoute(
  { auth: 'required', body: estimateUpdateSchema },
  async ({ auth, body, params }) => updateEstimate(auth!, parseId(params.id), body),
);
export const DELETE = apiRoute({ auth: 'required' }, async ({ auth, params }) => {
  await deleteEstimate(auth!, parseId(params.id));
  return { ok: true };
});
