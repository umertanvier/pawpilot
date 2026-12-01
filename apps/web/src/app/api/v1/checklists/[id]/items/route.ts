import { checklistCustomItemSchema } from '@pawpilot/shared';
import { NextResponse } from 'next/server';
import { apiRoute, parseId } from '@/server/api';
import { addCustomItem } from '@/server/services/checklists';

/** Add your own item to a checklist. */
export const POST = apiRoute(
  { auth: 'required', body: checklistCustomItemSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body, params }) =>
    NextResponse.json(await addCustomItem(auth!, parseId(params.id), body), { status: 201 }),
);
