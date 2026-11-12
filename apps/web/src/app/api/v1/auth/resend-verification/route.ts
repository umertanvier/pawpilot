import { forgotPasswordSchema } from '@pawpilot/shared';
import { apiRoute } from '@/server/api';
import { checkRateLimit } from '@/server/rate-limit';
import { CHECK_EMAIL_MESSAGE, resendVerification } from '@/server/services/auth';

export const POST = apiRoute(
  { auth: 'none', body: forgotPasswordSchema, rateLimit: { name: 'resendVerification', by: 'ip' } },
  async ({ body }) => {
    await checkRateLimit('resendVerification', `email:${body.email}`);
    await resendVerification(body.email);
    return { ok: true, message: CHECK_EMAIL_MESSAGE };
  },
);
