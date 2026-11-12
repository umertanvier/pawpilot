import { z } from 'zod';
import { apiRoute } from '@/server/api';
import { reauthWithCode, reauthWithPassword, sendReauthCode } from '@/server/services/auth';

const body = z.union([
  z.object({ password: z.string().min(1, 'Please enter your password.').max(128) }),
  z.object({ code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code from your email.') }),
  z.object({ sendCode: z.literal(true) }),
]);

/** Confirm identity before sensitive actions (valid for 10 minutes). */
export const POST = apiRoute(
  { auth: 'required', body, rateLimit: { name: 'reauth', by: 'user' } },
  async ({ auth, body }) => {
    if ('sendCode' in body) {
      await sendReauthCode(auth!);
      return { ok: true, message: 'We emailed you a 6-digit code.' };
    }
    if ('password' in body) await reauthWithPassword(auth!, body.password);
    else await reauthWithCode(auth!, body.code);
    return { ok: true, validForMinutes: 10 };
  },
);
