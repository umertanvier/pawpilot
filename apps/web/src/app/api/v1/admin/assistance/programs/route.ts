import { NextResponse } from 'next/server';
import { programWriteSchema } from '@pawpilot/shared';
import { z } from 'zod';
import { apiRoute } from '@/server/api';
import { adminListPrograms, adminSaveProgram } from '@/server/services/assistance';

/** Directory editors only (others get "not found"). */
export const GET = apiRoute({ auth: 'required' }, async ({ auth, req }) => {
  const status = z
    .enum(['active', 'paused', 'unverified', 'retired'])
    .optional()
    .parse(new URL(req.url).searchParams.get('status') ?? undefined);
  return { data: await adminListPrograms(auth!, status) };
});
export const POST = apiRoute(
  { auth: 'required', body: programWriteSchema },
  async ({ auth, body }) =>
    NextResponse.json(await adminSaveProgram(auth!, null, body), { status: 201 }),
);
