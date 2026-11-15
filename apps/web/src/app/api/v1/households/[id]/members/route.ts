import { apiRoute, parseId } from '@/server/api';
import { listMembers } from '@/server/services/members';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) => ({
  data: await listMembers(auth!, parseId(params.id)),
}));
