import { sitterAccessSchema } from '@pawpilot/shared';
import { NextResponse } from 'next/server';
import { apiRoute, parseId } from '@/server/api';
import { createSitterAccess, listSitterAccess } from '@/server/services/sitter';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) => ({
  data: await listSitterAccess(auth!, parseId(params.id)),
}));

/** A new access window for an existing sitter. */
export const POST = apiRoute(
  { auth: 'required', body: sitterAccessSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body, params }) =>
    NextResponse.json(await createSitterAccess(auth!, parseId(params.id), body), { status: 201 }),
);
