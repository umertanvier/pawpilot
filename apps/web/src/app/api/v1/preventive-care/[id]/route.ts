import { preventiveUpdateSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { deletePreventive, getPreventive, updatePreventive } from '@/server/services/care';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) =>
  getPreventive(auth!, parseId(params.id)),
);

export const PATCH = apiRoute(
  { auth: 'required', body: preventiveUpdateSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body, params }) => updatePreventive(auth!, parseId(params.id), body),
);

export const DELETE = apiRoute({ auth: 'required' }, async ({ auth, params }) => {
  await deletePreventive(auth!, parseId(params.id));
  return { ok: true };
});
