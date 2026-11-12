import { apiRoute } from '@/server/api';
import { signOut } from '@/server/services/auth';

export const POST = apiRoute({ auth: 'optional' }, async () => {
  await signOut('local');
  return { ok: true };
});
