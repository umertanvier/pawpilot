import { apiRoute } from '@/server/api';
import { calendarFeed } from '@/server/services/notifications';

/** Private calendar subscription (read-only). The secret link is the only key, so it can be turned off. */
export const GET = apiRoute(
  { auth: 'none', rateLimit: { name: 'general', by: 'ip' } },
  async ({ params }) => {
    const token = String(params.token ?? '').replace(/\.ics$/, '');
    const body = await calendarFeed(token);
    return new Response(body, {
      headers: {
        'content-type': 'text/calendar; charset=utf-8',
        'content-disposition': 'inline; filename="pawpilot.ics"',
        'cache-control': 'private, max-age=900',
        'x-robots-tag': 'noindex',
        'referrer-policy': 'no-referrer',
      },
    });
  },
);
