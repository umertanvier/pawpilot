import { apiRoute } from '@/server/api';
import { previewInvitation } from '@/server/services/members';

/** Works signed out: shows household name, inviter, role and pets — nothing sensitive. */
export const GET = apiRoute(
  { auth: 'optional', rateLimit: { name: 'general', by: 'ip' } },
  async ({ auth, req }) => {
    const token = new URL(req.url).searchParams.get('token') ?? '';
    return previewInvitation(token, auth ?? null);
  },
);
