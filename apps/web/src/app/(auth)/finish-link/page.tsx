import type { Metadata } from 'next';
import { FinishLink } from '@/components/auth/finish-link';
import { safeNextPath } from '@/lib/safe-redirect';

export const metadata: Metadata = { title: 'Opening your link', robots: { index: false } };

/**
 * Landing point when an email link used Supabase's standard template (new free Supabase
 * projects without their own email sender can't change templates): the sign-in tokens arrive
 * in the part of the address after "#", which only the browser can read.
 */
export default async function FinishLinkPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  return <FinishLink next={safeNextPath(sp.next, '/welcome')} />;
}
