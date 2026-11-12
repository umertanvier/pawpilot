import 'server-only';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { AppError, type MeResponse } from '@pawpilot/shared';
import { getAuth, type AuthContext } from './auth';
import { getMe } from './services/profile';

/** Per-request cached current user for server-rendered pages. Redirects when signed out. */
export const requirePageUser = cache(async (): Promise<{ auth: AuthContext; me: MeResponse }> => {
  let auth: AuthContext | null = null;
  try {
    auth = await getAuth(null);
  } catch (e) {
    if (e instanceof AppError && e.code === 'NOT_CONFIGURED')
      redirect('/sign-in?error=not_configured');
    throw e;
  }
  if (!auth) redirect('/sign-in');
  try {
    return { auth, me: await getMe(auth) };
  } catch (e) {
    if (e instanceof AppError && e.code === 'UNAUTHENTICATED') redirect('/sign-in');
    throw e;
  }
});
