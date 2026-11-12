import { accountDeletionSchema } from '@pawpilot/shared';
import { apiRoute } from '@/server/api';
import { cancelAccountDeletion, requestAccountDeletion } from '@/server/services/account';
import { createAdminClient } from '@/server/supabase';
import { adminConfigured } from '@/server/env';
import { signOut } from '@/server/services/auth';

/** Request deletion (re-auth required). Signs the user out everywhere. */
export const POST = apiRoute(
  { auth: 'required', body: accountDeletionSchema, rateLimit: { name: 'reauth', by: 'user' } },
  async ({ auth, body, req }) => {
    const result = await requestAccountDeletion(auth!, body);
    const bearer = req.headers.get('authorization')?.slice(7);
    if (auth!.via === 'bearer' && bearer && adminConfigured()) {
      await createAdminClient().auth.admin.signOut(bearer, 'global');
    } else if (auth!.via === 'cookie') {
      await signOut('global');
    }
    return result;
  },
);

/** Cancel during the grace period (user signs back in first). */
export const DELETE = apiRoute({ auth: 'required' }, async ({ auth }) => {
  await cancelAccountDeletion(auth!);
  return { ok: true };
});
