import { careTaskCreateSchema } from '@pawpilot/shared';
import { NextResponse } from 'next/server';
import { apiRoute, parseId } from '@/server/api';
import { createTask, listTasks } from '@/server/services/tasks';
import { z } from 'zod';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, req }) => {
  const sp = new URL(req.url).searchParams;
  const petId = sp.get('petId');
  const householdId = sp.get('householdId');
  return {
    data: await listTasks(auth!, {
      householdId: householdId ? parseId(householdId) : undefined,
      petId: petId ? parseId(petId) : undefined,
      mine: sp.get('mine') === 'true',
      includeInactive: sp.get('includeInactive') === 'true',
    }),
  };
});

const createBody = careTaskCreateSchema.and(z.object({ householdId: z.uuid() }));

export const POST = apiRoute(
  { auth: 'required', body: createBody, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body }) => {
    const { householdId, ...input } = body;
    return NextResponse.json(await createTask(auth!, householdId, input), { status: 201 });
  },
);
