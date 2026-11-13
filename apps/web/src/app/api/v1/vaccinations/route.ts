import { vaccinationCreateSchema } from '@pawpilot/shared';
import { NextResponse } from 'next/server';
import { apiRoute, parseId } from '@/server/api';
import { createVaccination, listVaccinations } from '@/server/services/care';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, req }) => {
  const sp = new URL(req.url).searchParams;
  const petId = sp.get('petId');
  return { data: await listVaccinations(auth!, petId ? parseId(petId) : undefined) };
});

export const POST = apiRoute(
  { auth: 'required', body: vaccinationCreateSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body }) =>
    NextResponse.json(await createVaccination(auth!, body), { status: 201 }),
);
