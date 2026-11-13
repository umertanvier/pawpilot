import { medicationCreateSchema } from '@pawpilot/shared';
import { NextResponse } from 'next/server';
import { apiRoute, parseId } from '@/server/api';
import { createMedication, listMedications } from '@/server/services/medications';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, req }) => {
  const sp = new URL(req.url).searchParams;
  const petId = sp.get('petId');
  const status = sp.get('status') ?? undefined;
  return {
    data: await listMedications(auth!, { petId: petId ? parseId(petId) : undefined, status }),
  };
});

export const POST = apiRoute(
  { auth: 'required', body: medicationCreateSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body }) => NextResponse.json(await createMedication(auth!, body), { status: 201 }),
);
