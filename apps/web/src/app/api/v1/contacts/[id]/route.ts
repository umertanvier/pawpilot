import { contactInputSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { deleteContact, updateContact } from '@/server/services/contacts';

export const PUT = apiRoute(
  { auth: 'required', body: contactInputSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body, params }) => updateContact(auth!, parseId(params.id), body),
);

export const DELETE = apiRoute({ auth: 'required' }, async ({ auth, params }) => {
  await deleteContact(auth!, parseId(params.id));
  return { ok: true };
});
