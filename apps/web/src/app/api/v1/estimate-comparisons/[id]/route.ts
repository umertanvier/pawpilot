import { comparisonUpdateSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { deleteComparison, getComparison, updateComparison } from '@/server/services/vet-bills';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) =>
  getComparison(auth!, parseId(params.id)),
);
export const PATCH = apiRoute(
  { auth: 'required', body: comparisonUpdateSchema },
  async ({ auth, body, params }) => updateComparison(auth!, parseId(params.id), body),
);
export const DELETE = apiRoute({ auth: 'required' }, async ({ auth, params }) => {
  await deleteComparison(auth!, parseId(params.id));
  return { ok: true };
});
