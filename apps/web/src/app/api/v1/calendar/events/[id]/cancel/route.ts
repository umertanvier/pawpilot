import { calendarEventCancelSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { cancelEvent } from '@/server/services/calendar';

export const POST = apiRoute(
  { auth: 'required', body: calendarEventCancelSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body, params }) => {
    await cancelEvent(auth!, parseId(params.id), body);
    return { ok: true };
  },
);
