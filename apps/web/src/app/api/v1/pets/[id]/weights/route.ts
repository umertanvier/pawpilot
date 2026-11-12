import { weightInputSchema } from '@pawpilot/shared';
import { NextResponse } from 'next/server';
import { apiRoute, parseId } from '@/server/api';
import { addWeight, listWeights } from '@/server/services/pets';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) => ({
  data: await listWeights(auth!, parseId(params.id)),
}));

export const POST = apiRoute(
  { auth: 'required', body: weightInputSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body, params }) =>
    NextResponse.json(await addWeight(auth!, parseId(params.id), body), { status: 201 }),
);
