import { healthRecordCreateSchema } from '@pawpilot/shared';
import { NextResponse } from 'next/server';
import { apiRoute } from '@/server/api';
import { createHealthRecord } from '@/server/services/health';

export const POST = apiRoute(
  { auth: 'required', body: healthRecordCreateSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body }) =>
    NextResponse.json(await createHealthRecord(auth!, body), { status: 201 }),
);
