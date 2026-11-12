import { createHouseholdSchema } from '@pawpilot/shared';
import { NextResponse } from 'next/server';
import { apiRoute } from '@/server/api';
import { createHousehold } from '@/server/services/households';

export const POST = apiRoute(
  { auth: 'required', body: createHouseholdSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body }) => NextResponse.json(await createHousehold(auth!, body), { status: 201 }),
);
