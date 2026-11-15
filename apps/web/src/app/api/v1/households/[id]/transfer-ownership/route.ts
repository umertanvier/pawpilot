import { transferOwnershipSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { requireRecentReauth } from '@/server/services/account';
import { transferOwnership } from '@/server/services/members';

/** Hands the household to a family member or caregiver. Needs a recent password confirmation. */
export const POST = apiRoute(
  { auth: 'required', body: transferOwnershipSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body, params }) => {
    await requireRecentReauth(auth!);
    await transferOwnership(auth!, parseId(params.id), body.memberId);
    return { ok: true };
  },
);
