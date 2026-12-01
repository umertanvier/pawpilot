import { apiRoute, parseId } from '@/server/api';
import { deleteChecklist, getChecklist } from '@/server/services/checklists';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) =>
  getChecklist(auth!, parseId(params.id)),
);

export const DELETE = apiRoute({ auth: 'required' }, async ({ auth, params }) => {
  await deleteChecklist(auth!, parseId(params.id));
  return { ok: true };
});
