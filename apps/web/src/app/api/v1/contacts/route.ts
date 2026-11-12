import { contactInputSchema } from '@pawpilot/shared';
import { NextResponse } from 'next/server';
import { apiRoute } from '@/server/api';
import { createContact, listContacts } from '@/server/services/contacts';

export const GET = apiRoute({ auth: 'required' }, async ({ auth }) => ({
  data: await listContacts(auth!),
}));

export const POST = apiRoute(
  { auth: 'required', body: contactInputSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body }) => NextResponse.json(await createContact(auth!, body), { status: 201 }),
);
