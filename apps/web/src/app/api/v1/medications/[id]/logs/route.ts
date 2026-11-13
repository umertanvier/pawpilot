import { medicationLogSchema } from '@pawpilot/shared';
import { NextResponse } from 'next/server';
import { apiRoute, parseId } from '@/server/api';
import { addDoseLog, listDoseLogs } from '@/server/services/medications';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, params, req }) => {
  const limit = Math.min(
    500,
    Math.max(1, Number(new URL(req.url).searchParams.get('limit') ?? '100') || 100),
  );
  return { data: await listDoseLogs(auth!, parseId(params.id), limit) };
});

export const POST = apiRoute(
  { auth: 'required', body: medicationLogSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body, params }) =>
    NextResponse.json(await addDoseLog(auth!, parseId(params.id), body), { status: 201 }),
);
