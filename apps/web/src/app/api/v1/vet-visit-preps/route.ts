import { prepCreateSchema } from '@pawpilot/shared';
import { NextResponse } from 'next/server';
import { apiRoute } from '@/server/api';
import { createPrep, listPreps } from '@/server/services/reports';

/** Vet Visit Prep summaries (M13). `?petId=` narrows to one pet. */
export const GET = apiRoute({ auth: 'required' }, async ({ auth, req }) => {
  const petId = new URL(req.url).searchParams.get('petId') ?? undefined;
  return {
    data: await listPreps(auth!, petId && /^[0-9a-f-]{36}$/i.test(petId) ? petId : undefined),
  };
});

export const POST = apiRoute(
  { auth: 'required', body: prepCreateSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body }) => NextResponse.json(await createPrep(auth!, body), { status: 201 }),
);
