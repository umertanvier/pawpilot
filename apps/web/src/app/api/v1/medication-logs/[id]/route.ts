import { apiRoute, parseId } from '@/server/api';
import { deleteDoseLog } from '@/server/services/medications';

export const DELETE = apiRoute({ auth: 'required' }, async ({ auth, params }) => {
  await deleteDoseLog(auth!, parseId(params.id));
  return { ok: true };
});
