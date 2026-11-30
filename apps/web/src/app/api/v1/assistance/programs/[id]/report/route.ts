import { NextResponse } from 'next/server';
import { issueReportSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { reportIssue } from '@/server/services/assistance';

/** "Something's wrong with this listing" — goes to the directory team. */
export const POST = apiRoute(
  { auth: 'required', body: issueReportSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body, params }) => {
    await reportIssue(auth!, parseId(params.id), body);
    return NextResponse.json({ ok: true }, { status: 201 });
  },
);
