import { NextResponse } from 'next/server';
import { comparisonCreateSchema } from '@pawpilot/shared';
import { z } from 'zod';
import { apiRoute } from '@/server/api';
import { createComparison, listComparisons } from '@/server/services/vet-bills';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, req }) => ({
  data: await listComparisons(
    auth!,
    z
      .object({ householdId: z.uuid().optional() })
      .parse(Object.fromEntries(new URL(req.url).searchParams)).householdId,
  ),
}));
export const POST = apiRoute(
  { auth: 'required', body: comparisonCreateSchema },
  async ({ auth, body }) => NextResponse.json(await createComparison(auth!, body), { status: 201 }),
);
