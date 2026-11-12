import 'server-only';
import { notFound, redirect } from 'next/navigation';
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

/** Load a pet for a page, turning "not found / not allowed / malformed id" into a 404 page. */
export async function requirePagePet(id: string) {
  const { auth, me } = await requirePageUser();
  const { getPet } = await import('./services/pets');
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  try {
    return { auth, me, pet: await getPet(auth, id) };
  } catch (e) {
    if (e instanceof AppError && e.code === 'NOT_FOUND') notFound();
    throw e;
  }
}

/** Load a document for a page (404 page if missing, not allowed, or a malformed id). */
export async function requirePageDocument(id: string) {
  const { auth, me } = await requirePageUser();
  const { getDocument } = await import('./services/documents');
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  try {
    return { auth, me, doc: await getDocument(auth, id) };
  } catch (e) {
    if (e instanceof AppError && e.code === 'NOT_FOUND') notFound();
    throw e;
  }
}
