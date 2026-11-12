import { signUpSchema, timezoneSchema } from '@pawpilot/shared';
import { apiRoute } from '@/server/api';
import { CHECK_EMAIL_MESSAGE, signUp } from '@/server/services/auth';
import { checkRateLimit } from '@/server/rate-limit';

const body = signUpSchema.extend({ timezone: timezoneSchema.optional() });

/** Email registration (web and mobile). Always answers the same way to avoid revealing accounts. */
export const POST = apiRoute(
  { auth: 'none', body, rateLimit: { name: 'signUp', by: 'ip' } },
  async ({ body: input }) => {
    await checkRateLimit('signUp', `email:${input.email}`);
    await signUp(input, input.timezone);
    return { ok: true, message: CHECK_EMAIL_MESSAGE };
  },
);

