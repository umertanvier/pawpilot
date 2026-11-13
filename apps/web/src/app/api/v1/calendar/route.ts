import { calendarQuerySchema } from '@pawpilot/shared';
import { apiRoute } from '@/server/api';
import { getCalendar } from '@/server/services/calendar';

/** Everything on the calendar between two instants (up to ~3 months): appointments, doses, care, events. */
export const GET = apiRoute(
  { auth: 'required', rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, req }) => {
    const q = calendarQuerySchema.parse(Object.fromEntries(new URL(req.url).searchParams));
    return { data: await getCalendar(auth!, q) };
  },
);
