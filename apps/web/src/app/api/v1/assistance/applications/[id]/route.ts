import { applicationUpdateSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { deleteApplication, getApplication, updateApplication } from '@/server/services/assistance';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) =>
  getApplication(auth!, parseId(params.id)),
);
export const PATCH = apiRoute(
  { auth: 'required', body: applicationUpdateSchema },
  async ({ auth, body, params }) => updateApplication(auth!, parseId(params.id), body),
);
export const DELETE = apiRoute({ auth: 'required' }, async ({ auth, params }) => {
  await deleteApplication(auth!, parseId(params.id));
  return { ok: true };
});
