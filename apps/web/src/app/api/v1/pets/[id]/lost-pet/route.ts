import { lostPackUpdateSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { getLostPack, updateLostPack } from '@/server/services/reports';

/** The Lost Pet information pack (M23). */
export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) =>
  getLostPack(auth!, parseId(params.id)),
);

export const PATCH = apiRoute(
  { auth: 'required', body: lostPackUpdateSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body, params }) => updateLostPack(auth!, parseId(params.id), body),
);
