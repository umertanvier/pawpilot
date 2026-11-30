import { NextResponse } from 'next/server';
import { claimCreateSchema } from '@pawpilot/shared';
import { z } from 'zod';
import { apiRoute } from '@/server/api';
import { createClaim, listClaims } from '@/server/services/insurance';

const qs = z.object({
  householdId: z.uuid().optional(),
  petId: z.uuid().optional(),
  policyId: z.uuid().optional(),
});
export const GET = apiRoute({ auth: 'required' }, async ({ auth, req }) => ({
  data: await listClaims(auth!, qs.parse(Object.fromEntries(new URL(req.url).searchParams))),
}));
export const POST = apiRoute(
  { auth: 'required', body: claimCreateSchema },
  async ({ auth, body }) => NextResponse.json(await createClaim(auth!, body), { status: 201 }),
);
