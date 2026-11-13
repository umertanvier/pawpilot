import { calendarEventUpdateSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { deleteEvent, getEvent, updateEvent } from '@/server/services/calendar';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) =>
  getEvent(auth!, parseId(params.id)),
);

/** Edit an event. For repeating events, `scope` is "this", "following" or "all". */
export const PATCH = apiRoute(
  { auth: 'required', body: calendarEventUpdateSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body, params }) => updateEvent(auth!, parseId(params.id), body),
);

export const DELETE = apiRoute({ auth: 'required' }, async ({ auth, params }) => {
  await deleteEvent(auth!, parseId(params.id));
  return { ok: true };
});
