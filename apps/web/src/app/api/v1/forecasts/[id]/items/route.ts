import { NextResponse } from 'next/server';
import { forecastItemCreateSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { addForecastItem } from '@/server/services/forecast';

export const POST = apiRoute(
  { auth: 'required', body: forecastItemCreateSchema },
  async ({ auth, body, params }) =>
    NextResponse.json(await addForecastItem(auth!, parseId(params.id), body), { status: 201 }),
);
