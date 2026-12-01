import { checklistCreateSchema } from '@pawpilot/shared';
import { NextResponse } from 'next/server';
import { apiRoute, parseId } from '@/server/api';
import { createChecklist, listChecklists } from '@/server/services/checklists';

/** The pet's life-stage checklists (M20), the suggested stage, and the ones still available. */
export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) =>
  listChecklists(auth!, parseId(params.id)),
);

export const POST = apiRoute(
  { auth: 'required', body: checklistCreateSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body, params }) =>
    NextResponse.json(await createChecklist(auth!, parseId(params.id), body.lifeStage), {
      status: 201,
    }),
);
