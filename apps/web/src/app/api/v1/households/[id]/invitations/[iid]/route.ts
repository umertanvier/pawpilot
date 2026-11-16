import { apiRoute, parseId } from '@/server/api';
import { resendInvitation, revokeInvitation } from '@/server/services/members';

/** Resend: makes a fresh link (the old one stops working). */
export const POST = apiRoute(
  { auth: 'required', rateLimit: { name: 'invite', by: 'user' } },
  async ({ auth, params }) => resendInvitation(auth!, parseId(params.id), parseId(params.iid)),
);

export const DELETE = apiRoute(
  { auth: 'required', rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, params }) => {
    await revokeInvitation(auth!, parseId(params.id), parseId(params.iid));
    return { ok: true };
  },
);
