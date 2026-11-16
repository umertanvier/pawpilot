import type { Metadata } from 'next';
import { SignUpForm } from '@/components/auth/sign-up-form';
import { safeNextPath } from '@/lib/safe-redirect';

export const metadata: Metadata = {
  title: 'Create your account',
  alternates: { canonical: '/sign-up' },
};

export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const sp = await searchParams;
  return (
    <>
      <h1 className="text-[26px] font-bold tracking-tight text-ink">Create your account</h1>
      <p className="mb-6 mt-1 text-[15px] text-muted">Free for one pet. No card needed.</p>
      <SignUpForm next={safeNextPath(sp.next, '/welcome')} />
    </>
  );
}
