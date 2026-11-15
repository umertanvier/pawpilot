import { acceptInvitationSchema } from '@pawpilot/shared';
import { apiRoute } from '@/server/api';
import { acceptInvitation } from '@/server/services/members';

export const POST = apiRoute(
  { auth: 'required', body: acceptInvitationSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body }) => acceptInvitation(auth!, body),
);
