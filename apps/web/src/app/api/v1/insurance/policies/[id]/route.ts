import { policyUpdateSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { deletePolicy, getPolicy, updatePolicy } from '@/server/services/insurance';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) =>
  getPolicy(auth!, parseId(params.id)),
);
export const PATCH = apiRoute(
  { auth: 'required', body: policyUpdateSchema },
  async ({ auth, body, params }) => updatePolicy(auth!, parseId(params.id), body),
);
export const DELETE = apiRoute({ auth: 'required' }, async ({ auth, params }) => {
  await deletePolicy(auth!, parseId(params.id));
  return { ok: true };
});
