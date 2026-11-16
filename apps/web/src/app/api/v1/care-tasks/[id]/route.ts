import { careTaskUpdateSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { deleteTask, getTask, updateTask } from '@/server/services/tasks';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) =>
  getTask(auth!, parseId(params.id)),
);

export const PATCH = apiRoute(
  { auth: 'required', body: careTaskUpdateSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body, params }) => updateTask(auth!, parseId(params.id), body),
);

export const DELETE = apiRoute({ auth: 'required' }, async ({ auth, params }) => {
  await deleteTask(auth!, parseId(params.id));
  return { ok: true };
});
