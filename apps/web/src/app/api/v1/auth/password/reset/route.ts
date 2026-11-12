import { resetPasswordSchema } from '@pawpilot/shared';
import { apiRoute } from '@/server/api';
import { updatePasswordWithSession } from '@/server/services/auth';
import { withUser } from '@/server/db';
import { audit } from '@/server/services/audit';

/** Complete a password reset. The emailed link signs the user into a short recovery session first. */
export const POST = apiRoute(
  { auth: 'required', body: resetPasswordSchema, rateLimit: { name: 'reauth', by: 'user' } },
  async ({ auth, body }) => {
    await updatePasswordWithSession(body.password);
    await withUser(auth!, (tx) =>
      audit(tx, null, 'account.password_reset', 'profile', auth!.userId),
    );
    return { ok: true };
  },
);
