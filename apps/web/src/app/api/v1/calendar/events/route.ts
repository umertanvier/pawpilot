import { calendarEventCreateSchema } from '@pawpilot/shared';
import { NextResponse } from 'next/server';
import { apiRoute } from '@/server/api';
import { createEvent } from '@/server/services/calendar';

export const POST = apiRoute(
  { auth: 'required', body: calendarEventCreateSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body }) => NextResponse.json(await createEvent(auth!, body), { status: 201 }),
);
