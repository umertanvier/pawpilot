import { NextResponse } from 'next/server';
import { forecastCreateSchema } from '@pawpilot/shared';
import { z } from 'zod';
import { apiRoute } from '@/server/api';
import { createForecast, listForecasts } from '@/server/services/forecast';

const hq = z.object({ householdId: z.uuid().optional() });
export const GET = apiRoute({ auth: 'required' }, async ({ auth, req }) => ({
  data: await listForecasts(
    auth!,
    hq.parse(Object.fromEntries(new URL(req.url).searchParams)).householdId,
  ),
}));
export const POST = apiRoute(
  { auth: 'required', body: forecastCreateSchema },
  async ({ auth, body, req }) =>
    NextResponse.json(
      await createForecast(
        auth!,
        body,
        hq.parse(Object.fromEntries(new URL(req.url).searchParams)).householdId,
      ),
      { status: 201 },
    ),
);
