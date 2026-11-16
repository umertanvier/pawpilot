import { sitterAccessUpdateSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { getSitterAccess, revokeSitterAccess, updateSitterAccess } from '@/server/services/sitter';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) =>
  getSitterAccess(auth!, parseId(params.id)),
);

export const PATCH = apiRoute(
  { auth: 'required', body: sitterAccessUpdateSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body, params }) => updateSitterAccess(auth!, parseId(params.id), body),
);

/** Revoke now. */
export const DELETE = apiRoute(
  { auth: 'required', rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, params }) => {
    await revokeSitterAccess(auth!, parseId(params.id));
    return { ok: true };
  },
);
