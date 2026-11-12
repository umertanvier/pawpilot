import type { Metadata } from 'next';
import { SignUpForm } from '@/components/auth/sign-up-form';

export const metadata: Metadata = {
  title: 'Create your account',
  alternates: { canonical: '/sign-up' },
};

export default function SignUpPage() {
  return (
    <>
      <h1 className="text-[26px] font-bold tracking-tight text-ink">Create your account</h1>
      <p className="mb-6 mt-1 text-[15px] text-muted">Free for one pet. No card needed.</p>
      <SignUpForm />
    </>
  );
}
