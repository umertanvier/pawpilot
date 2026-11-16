import { apiRoute } from '@/server/api';
import { myPendingInvitations } from '@/server/services/members';

/** Invitations waiting for the signed-in person's verified email. */
export const GET = apiRoute({ auth: 'required' }, async ({ auth }) => ({
  data: await myPendingInvitations(auth!),
}));
