import type { Metadata } from 'next';
import { ResetPasswordForm } from '@/components/auth/password-forms';

export const metadata: Metadata = { title: 'Choose a new password', robots: { index: false } };

export default function ResetPasswordPage() {
  return (
    <>
      <h1 className="text-[26px] font-bold tracking-tight text-ink">Choose a new password</h1>
      <p className="mb-6 mt-1 text-[15px] text-muted">You’ll stay signed in on this device.</p>
      <ResetPasswordForm />
    </>
  );
}
