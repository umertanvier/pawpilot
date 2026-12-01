import { reportShareSchema } from '@pawpilot/shared';
import { NextResponse } from 'next/server';
import { apiRoute, parseId } from '@/server/api';
import { sharePrep } from '@/server/services/reports';

/** A private link to a frozen copy of the summary (e.g. to send to the clinic ahead of the visit). */
export const POST = apiRoute(
  { auth: 'required', body: reportShareSchema, rateLimit: { name: 'share', by: 'user' } },
  async ({ auth, body, params }) =>
    NextResponse.json(await sharePrep(auth!, parseId(params.id), body), { status: 201 }),
);
