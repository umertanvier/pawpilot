import { readyAddSchema } from '@pawpilot/shared';
import { NextResponse } from 'next/server';
import { apiRoute, parseId } from '@/server/api';
import { addReadyItem, dismissReadyItem } from '@/server/services/imports';

/** Add a detail confirmed from a document to its section (medications, vaccinations, health records). */
export const POST = apiRoute(
  { auth: 'required', body: readyAddSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body, params }) =>
    NextResponse.json(await addReadyItem(auth!, parseId(params.id), body.fields), { status: 201 }),
);

export const DELETE = apiRoute({ auth: 'required' }, async ({ auth, params }) => {
  await dismissReadyItem(auth!, parseId(params.id));
  return { ok: true };
});
