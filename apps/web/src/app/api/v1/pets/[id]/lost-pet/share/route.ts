import { reportShareSchema } from '@pawpilot/shared';
import { NextResponse } from 'next/server';
import { apiRoute, parseId } from '@/server/api';
import { shareLostPack } from '@/server/services/reports';

/** A link to post publicly. Asks for the password first (it shows contact details to anyone). */
export const POST = apiRoute(
  { auth: 'required', body: reportShareSchema, rateLimit: { name: 'share', by: 'user' } },
  async ({ auth, body, params }) =>
    NextResponse.json(await shareLostPack(auth!, parseId(params.id), body), { status: 201 }),
);
