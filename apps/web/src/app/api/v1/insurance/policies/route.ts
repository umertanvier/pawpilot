import { NextResponse } from 'next/server';
import { policyCreateSchema } from '@pawpilot/shared';
import { z } from 'zod';
import { apiRoute } from '@/server/api';
import { createPolicy, listPolicies } from '@/server/services/insurance';

const qs = z.object({ householdId: z.uuid().optional(), petId: z.uuid().optional() });
export const GET = apiRoute({ auth: 'required' }, async ({ auth, req }) => ({
  data: await listPolicies(auth!, qs.parse(Object.fromEntries(new URL(req.url).searchParams))),
}));
export const POST = apiRoute(
  { auth: 'required', body: policyCreateSchema },
  async ({ auth, body }) => NextResponse.json(await createPolicy(auth!, body), { status: 201 }),
);
