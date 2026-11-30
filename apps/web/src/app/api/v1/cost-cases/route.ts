import { NextResponse } from 'next/server';
import { costCaseSchema } from '@pawpilot/shared';
import { z } from 'zod';
import { apiRoute } from '@/server/api';
import { createCase, listCases } from '@/server/services/vet-bills';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, req }) => ({
  data: await listCases(
    auth!,
    z
      .object({ householdId: z.uuid().optional() })
      .parse(Object.fromEntries(new URL(req.url).searchParams)).householdId,
  ),
}));
export const POST = apiRoute({ auth: 'required', body: costCaseSchema }, async ({ auth, body }) =>
  NextResponse.json(await createCase(auth!, body), { status: 201 }),
);
