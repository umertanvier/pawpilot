import { apiRoute, parseId } from '@/server/api';
import { getProgram } from '@/server/services/assistance';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) =>
  getProgram(auth!, parseId(params.id)),
);
