import { programWriteSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { adminSaveProgram } from '@/server/services/assistance';

/** Any edit sends the listing back to "unverified" until it's checked again. */
export const PUT = apiRoute(
  { auth: 'required', body: programWriteSchema },
  async ({ auth, body, params }) => adminSaveProgram(auth!, parseId(params.id), body),
);
