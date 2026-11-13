import { refillSchema } from '@pawpilot/shared';
import { NextResponse } from 'next/server';
import { apiRoute, parseId } from '@/server/api';
import { addRefill, listRefills } from '@/server/services/medications';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) => ({
  data: await listRefills(auth!, parseId(params.id)),
}));

export const POST = apiRoute(
  { auth: 'required', body: refillSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body, params }) =>
    NextResponse.json(await addRefill(auth!, parseId(params.id), body), { status: 201 }),
);
