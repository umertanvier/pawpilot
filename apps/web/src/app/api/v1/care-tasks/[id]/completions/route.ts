import { taskCompletionSchema } from '@pawpilot/shared';
import { NextResponse } from 'next/server';
import { apiRoute, parseId } from '@/server/api';
import { completeTask } from '@/server/services/tasks';

/** Mark done / skipped — for a scheduled moment (scheduledFor) or just "done it". */
export const POST = apiRoute(
  { auth: 'required', body: taskCompletionSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body, params }) =>
    NextResponse.json(await completeTask(auth!, parseId(params.id), body), { status: 201 }),
);
