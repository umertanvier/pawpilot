import { apiRoute, parseId } from '@/server/api';
import { recordRevisions } from '@/server/services/health';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) => ({
  data: await recordRevisions(auth!, parseId(params.id)),
}));
