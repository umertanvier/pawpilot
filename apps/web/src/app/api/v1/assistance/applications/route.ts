import { NextResponse } from 'next/server';
import { applicationCreateSchema } from '@pawpilot/shared';
import { z } from 'zod';
import { apiRoute } from '@/server/api';
import { createApplication, listApplications } from '@/server/services/assistance';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, req }) => ({
  data: await listApplications(
    auth!,
    z
      .object({ householdId: z.uuid().optional() })
      .parse(Object.fromEntries(new URL(req.url).searchParams)).householdId,
  ),
}));
export const POST = apiRoute(
  { auth: 'required', body: applicationCreateSchema },
  async ({ auth, body }) =>
    NextResponse.json(await createApplication(auth!, body), { status: 201 }),
);
