import { duplicateResolveSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { resolveDuplicate } from '@/server/services/documents';

/** Keep both, or remove one — always the person's choice. */
export const POST = apiRoute(
  { auth: 'required', body: duplicateResolveSchema },
  async ({ auth, params, body }) =>
    resolveDuplicate(auth!, parseId(params.id), parseId(params.dupId), body.resolution),
);
