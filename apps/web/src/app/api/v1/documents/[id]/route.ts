import { deleteDocumentSchema, documentUpdateSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { deleteDocument, getDocument, updateDocument } from '@/server/services/documents';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) =>
  getDocument(auth!, parseId(params.id)),
);

/** Rename, label (categorize), move to another pet, or set the type / date yourself. */
export const PATCH = apiRoute(
  { auth: 'required', body: documentUpdateSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, params, body }) => updateDocument(auth!, parseId(params.id), body),
);

/** Permanent delete — only ever on the person's explicit request (body must say confirm: true). */
export const DELETE = apiRoute(
  { auth: 'required', body: deleteDocumentSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, params }) => {
    await deleteDocument(auth!, parseId(params.id));
    return { ok: true };
  },
);
