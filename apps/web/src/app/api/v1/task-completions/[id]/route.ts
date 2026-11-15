import { apiRoute, parseId } from '@/server/api';
import { undoCompletion } from '@/server/services/tasks';

export const DELETE = apiRoute({ auth: 'required' }, async ({ auth, params }) => {
  await undoCompletion(auth!, parseId(params.id));
  return { ok: true };
});
