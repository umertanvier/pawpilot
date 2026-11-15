import { acceptInvitationSchema } from '@pawpilot/shared';
import { apiRoute } from '@/server/api';
import { declineInvitation } from '@/server/services/members';

export const POST = apiRoute(
  { auth: 'required', body: acceptInvitationSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body }) => {
    await declineInvitation(auth!, body);
    return { ok: true };
  },
);
