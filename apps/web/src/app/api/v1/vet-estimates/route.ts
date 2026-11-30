import { NextResponse } from 'next/server';
import { estimateCreateSchema } from '@pawpilot/shared';
import { z } from 'zod';
import { apiRoute } from '@/server/api';
import { createEstimate, listEstimates } from '@/server/services/vet-bills';

const qs = z.object({ householdId: z.uuid().optional(), petId: z.uuid().optional() });
export const GET = apiRoute({ auth: 'required' }, async ({ auth, req }) => ({
  data: await listEstimates(auth!, qs.parse(Object.fromEntries(new URL(req.url).searchParams))),
}));
export const POST = apiRoute(
  { auth: 'required', body: estimateCreateSchema },
  async ({ auth, body }) => NextResponse.json(await createEstimate(auth!, body), { status: 201 }),
);
