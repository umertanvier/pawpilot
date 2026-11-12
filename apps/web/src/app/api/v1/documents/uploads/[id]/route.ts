import { apiRoute, parseId } from '@/server/api';
import { getUpload } from '@/server/services/uploads';

/** Which pieces have arrived — used to resume an interrupted upload. */
export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) =>
  getUpload(auth!, parseId(params.id)),
);
