import { checklistReminderSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { setItemReminder } from '@/server/services/checklists';

/** Set, move or remove (`remove: true`) a one-time reminder for an item. */
export const PUT = apiRoute(
  { auth: 'required', body: checklistReminderSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body, params }) => setItemReminder(auth!, parseId(params.id), body),
);
