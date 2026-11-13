import { preventiveCreateSchema } from '@pawpilot/shared';
import { NextResponse } from 'next/server';
import { apiRoute, parseId } from '@/server/api';
import { createPreventive, listPreventive } from '@/server/services/care';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, req }) => {
  const sp = new URL(req.url).searchParams;
  const petId = sp.get('petId');
  return { data: await listPreventive(auth!, petId ? parseId(petId) : undefined) };
});

export const POST = apiRoute(
  { auth: 'required', body: preventiveCreateSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body }) => NextResponse.json(await createPreventive(auth!, body), { status: 201 }),
);
