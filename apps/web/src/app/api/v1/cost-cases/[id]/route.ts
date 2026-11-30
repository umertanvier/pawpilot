import { costCaseUpdateSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { deleteCase, getCase, updateCase } from '@/server/services/vet-bills';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) =>
  getCase(auth!, parseId(params.id)),
);
export const PATCH = apiRoute(
  { auth: 'required', body: costCaseUpdateSchema },
  async ({ auth, body, params }) => updateCase(auth!, parseId(params.id), body),
);
export const DELETE = apiRoute({ auth: 'required' }, async ({ auth, params }) => {
  await deleteCase(auth!, parseId(params.id));
  return { ok: true };
});
