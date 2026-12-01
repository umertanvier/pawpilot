import { reportShareSchema } from '@pawpilot/shared';
import { NextResponse } from 'next/server';
import { apiRoute, parseId } from '@/server/api';
import { sharePassport } from '@/server/services/reports';

/** A private, expiring link to a frozen copy of the passport, optionally with chosen documents. */
export const POST = apiRoute(
  { auth: 'required', body: reportShareSchema, rateLimit: { name: 'share', by: 'user' } },
  async ({ auth, body, params }) =>
    NextResponse.json(await sharePassport(auth!, parseId(params.id), body), { status: 201 }),
);
