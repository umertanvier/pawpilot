import { conversationCreateSchema } from '@pawpilot/shared';
import { apiRoute } from '@/server/api';
import { createConversation, listConversations } from '@/server/services/assistant';

export const GET = apiRoute({ auth: 'required' }, async ({ auth }) => ({
  data: await listConversations(auth!),
}));

export const POST = apiRoute(
  { auth: 'required', body: conversationCreateSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body }) => Response.json(await createConversation(auth!, body), { status: 201 }),
);
