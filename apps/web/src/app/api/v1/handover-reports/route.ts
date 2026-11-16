import { handoverSchema } from '@pawpilot/shared';
import { NextResponse } from 'next/server';
import { apiRoute, parseId } from '@/server/api';
import { createReport, listReports } from '@/server/services/household-reports';
import { z } from 'zod';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, req }) => {
  const householdId = new URL(req.url).searchParams.get('householdId') ?? '';
  return { data: await listReports(auth!, parseId(householdId)) };
});

export const POST = apiRoute(
  {
    auth: 'required',
    body: handoverSchema.and(z.object({ householdId: z.uuid() })),
    rateLimit: { name: 'general', by: 'user' },
  },
  async ({ auth, body }) => {
    const { householdId, ...input } = body;
    return NextResponse.json(await createReport(auth!, householdId, input), { status: 201 });
  },
);
