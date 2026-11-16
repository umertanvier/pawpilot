import { memberPermissionsSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { setPermissions } from '@/server/services/members';

/** Owner replaces a member's per-pet permissions. Pets left out lose access. */
export const PUT = apiRoute(
  { auth: 'required', body: memberPermissionsSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body, params }) =>
    setPermissions(auth!, parseId(params.id), parseId(params.mid), body),
);
