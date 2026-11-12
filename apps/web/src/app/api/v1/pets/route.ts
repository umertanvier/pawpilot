import { petCreateSchema } from '@pawpilot/shared';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { apiRoute } from '@/server/api';
import { createPet, listPets } from '@/server/services/pets';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, req }) => {
  const includeArchived = new URL(req.url).searchParams.get('includeArchived') === 'true';
  return { data: await listPets(auth!, { includeArchived }) };
});

const body = petCreateSchema.and(z.object({ householdId: z.uuid().optional() }));

export const POST = apiRoute(
  { auth: 'required', body, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body }) =>
    NextResponse.json(await createPet(auth!, body, body.householdId), { status: 201 }),
);
