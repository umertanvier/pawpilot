import { changePasswordSchema } from '@pawpilot/shared';
import { apiRoute } from '@/server/api';
import { requireRecentReauth } from '@/server/services/account';
import { updatePasswordWithSession } from '@/server/services/auth';
import { withUser } from '@/server/db';
import { audit } from '@/server/services/audit';

/** Web: change password while signed in (re-auth required). */
export const POST = apiRoute(
  { auth: 'required', body: changePasswordSchema, rateLimit: { name: 'reauth', by: 'user' } },
  async ({ auth, body }) => {
    await requireRecentReauth(auth!);
    await updatePasswordWithSession(body.newPassword);
    await withUser(auth!, (tx) =>
      audit(tx, null, 'account.password_changed', 'profile', auth!.userId),
    );
    return { ok: true };
  },
);
