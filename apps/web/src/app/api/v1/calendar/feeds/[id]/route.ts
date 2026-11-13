import { apiRoute, parseId } from '@/server/api';
import { revokeFeed } from '@/server/services/notifications';

export const DELETE = apiRoute({ auth: 'required' }, async ({ auth, params }) => {
  await revokeFeed(auth!, parseId(params.id));
  return { ok: true };
});
