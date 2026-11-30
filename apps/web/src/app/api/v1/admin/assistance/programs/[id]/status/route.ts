import { programVerifySchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { adminSetProgramStatus } from '@/server/services/assistance';

/** Verify (show to users), pause, retire, or send back to unverified. Needs a fresh password check. */
export const POST = apiRoute(
  { auth: 'required', body: programVerifySchema },
  async ({ auth, body, params }) => adminSetProgramStatus(auth!, parseId(params.id), body),
);
