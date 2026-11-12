import { signInSchema } from '@pawpilot/shared';
import { apiRoute } from '@/server/api';
import { checkRateLimit } from '@/server/rate-limit';
import { signInWithPassword } from '@/server/services/auth';

/** Website sign-in: sets secure HTTP-only session cookies. (Mobile signs in with the Supabase SDK.) */
export const POST = apiRoute(
  { auth: 'none', body: signInSchema, rateLimit: { name: 'signIn', by: 'ip' } },
  async ({ body }) => {
    await checkRateLimit('signInPerEmail', body.email);
    await signInWithPassword(body);
    return { ok: true };
  },
);
