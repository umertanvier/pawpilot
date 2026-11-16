import { shareLinkCreateSchema } from '@pawpilot/shared';
import { NextResponse } from 'next/server';
import { apiRoute, parseId } from '@/server/api';
import { createShareLink } from '@/server/services/household-reports';

/** Makes a share link with a frozen copy of the report. The URL is returned once. */
export const POST = apiRoute(
  { auth: 'required', body: shareLinkCreateSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body, params }) =>
    NextResponse.json(await createShareLink(auth!, parseId(params.id), body), { status: 201 }),
);
