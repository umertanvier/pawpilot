import { calendarFeedCreateSchema } from '@pawpilot/shared';
import { NextResponse } from 'next/server';
import { apiRoute } from '@/server/api';
import { createFeed, listFeeds } from '@/server/services/notifications';

export const GET = apiRoute({ auth: 'required' }, async ({ auth }) => ({
  data: await listFeeds(auth!),
}));

/** A new private calendar link. The full link is returned only this once. */
export const POST = apiRoute(
  { auth: 'required', body: calendarFeedCreateSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body }) =>
    NextResponse.json(await createFeed(auth!, body.householdId), { status: 201 }),
);
