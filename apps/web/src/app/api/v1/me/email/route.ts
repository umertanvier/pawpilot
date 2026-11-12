import { changeEmailSchema } from '@pawpilot/shared';
import { apiRoute } from '@/server/api';
import { requireRecentReauth } from '@/server/services/account';
import { requestEmailChange } from '@/server/services/auth';
import { withUser } from '@/server/db';
import { audit } from '@/server/services/audit';

/** Web: start an email change. Confirmation links go to BOTH the old and new address. */
export const POST = apiRoute(
  { auth: 'required', body: changeEmailSchema, rateLimit: { name: 'reauth', by: 'user' } },
  async ({ auth, body }) => {
    await requireRecentReauth(auth!);
    await requestEmailChange(body.newEmail);
    await withUser(auth!, (tx) =>
      audit(tx, null, 'account.email_change_requested', 'profile', auth!.userId),
    );
    return { ok: true, message: 'Check both your current and new inbox to confirm the change.' };
  },
);
