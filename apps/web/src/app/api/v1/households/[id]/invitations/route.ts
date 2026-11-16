import { inviteSchema } from '@pawpilot/shared';
import { NextResponse } from 'next/server';
import { apiRoute, parseId } from '@/server/api';
import { invite, listInvitations } from '@/server/services/members';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) => ({
  data: await listInvitations(auth!, parseId(params.id)),
}));

/** Invite by email. The response carries a link to share; an email goes out too when email is set up. */
export const POST = apiRoute(
  { auth: 'required', body: inviteSchema, rateLimit: { name: 'invite', by: 'user' } },
  async ({ auth, body, params }) =>
    NextResponse.json(await invite(auth!, parseId(params.id), body), { status: 201 }),
);
