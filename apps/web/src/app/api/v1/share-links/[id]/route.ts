import { apiRoute, parseId } from '@/server/api';
import { revokeShareLink } from '@/server/services/household-reports';

export const DELETE = apiRoute({ auth: 'required' }, async ({ auth, params }) => {
  await revokeShareLink(auth!, parseId(params.id));
  return { ok: true };
});
