import { forgotPasswordSchema } from '@pawpilot/shared';
import { apiRoute } from '@/server/api';
import { checkRateLimit } from '@/server/rate-limit';
import { CHECK_EMAIL_MESSAGE, sendPasswordReset } from '@/server/services/auth';

export const POST = apiRoute(
  { auth: 'none', body: forgotPasswordSchema, rateLimit: { name: 'passwordReset', by: 'ip' } },
  async ({ body }) => {
    await checkRateLimit('passwordReset', `email:${body.email}`);
    await sendPasswordReset(body.email);
    return { ok: true, message: CHECK_EMAIL_MESSAGE };
  },
);
