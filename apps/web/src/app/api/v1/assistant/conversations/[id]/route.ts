import { conversationUpdateSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import {
  deleteConversation,
  getConversation,
  renameConversation,
} from '@/server/services/assistant';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) =>
  getConversation(auth!, parseId(params.id)),
);

export const PATCH = apiRoute(
  { auth: 'required', body: conversationUpdateSchema },
  async ({ auth, params, body }) => renameConversation(auth!, parseId(params.id), body.title),
);

export const DELETE = apiRoute({ auth: 'required' }, async ({ auth, params }) => {
  await deleteConversation(auth!, parseId(params.id));
  return { ok: true };
});
