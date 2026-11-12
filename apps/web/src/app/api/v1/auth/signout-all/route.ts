import { apiRoute } from '@/server/api';
import { signOut } from '@/server/services/auth';
import { createAdminClient } from '@/server/supabase';
import { withUser } from '@/server/db';
import { audit } from '@/server/services/audit';

/** Sign out of every device (revokes all refresh tokens). */
export const POST = apiRoute({ auth: 'required' }, async ({ auth, req }) => {
  await withUser(auth!, (tx) =>
    audit(tx, null, 'account.signed_out_everywhere', 'profile', auth!.userId),
  );
  if (auth!.via === 'bearer') {
    const token = req.headers.get('authorization')!.slice(7);
    await createAdminClient().auth.admin.signOut(token, 'global');
  } else {
    await signOut('global');
  }
  return { ok: true };
});
