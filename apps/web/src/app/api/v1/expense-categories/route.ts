import { NextResponse } from 'next/server';
import { categoryCreateSchema } from '@pawpilot/shared';
import { z } from 'zod';
import { apiRoute } from '@/server/api';
import { createCategory, listCategories } from '@/server/services/expenses';

const hq = z.object({ householdId: z.uuid().optional() });

export const GET = apiRoute({ auth: 'required' }, async ({ auth, req }) => ({
  data: await listCategories(
    auth!,
    hq.parse(Object.fromEntries(new URL(req.url).searchParams)).householdId,
  ),
}));
export const POST = apiRoute(
  { auth: 'required', body: categoryCreateSchema },
  async ({ auth, body, req }) =>
    NextResponse.json(
      await createCategory(
        auth!,
        body,
        hq.parse(Object.fromEntries(new URL(req.url).searchParams)).householdId,
      ),
      { status: 201 },
    ),
);
