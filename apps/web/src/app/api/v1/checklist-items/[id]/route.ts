import { checklistItemUpdateSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { deleteItem, updateItem } from '@/server/services/checklists';

/** Tick off, hide or add a note to an item. Returns the whole checklist. */
export const PATCH = apiRoute(
  { auth: 'required', body: checklistItemUpdateSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body, params }) => updateItem(auth!, parseId(params.id), body),
);

export const DELETE = apiRoute({ auth: 'required' }, async ({ auth, params }) =>
  deleteItem(auth!, parseId(params.id)),
);
