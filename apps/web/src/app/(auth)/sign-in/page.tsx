import type { Metadata } from 'next';
import { SignInForm } from '@/components/auth/sign-in-form';
import { safeNextPath } from '@/lib/safe-redirect';

export const metadata: Metadata = { title: 'Sign in', robots: { index: false } };

const notices: Record<string, string> = {
  link_invalid: 'That link has expired or was already used. Please sign in, or request a new link.',
  oauth_failed: 'We couldn’t finish signing you in. Please try again.',
  not_configured: 'Sign-in isn’t set up on this server yet.',
  signed_out: 'You’ve been signed out.',
};

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  return (
    <>
      <h1 className="text-[26px] font-bold tracking-tight text-ink">Welcome back</h1>
      <p className="mb-6 mt-1 text-[15px] text-muted">Sign in to see your pets’ care.</p>
      <SignInForm next={safeNextPath(sp.next)} notice={sp.error ? notices[sp.error] : undefined} />
    </>
  );
}
