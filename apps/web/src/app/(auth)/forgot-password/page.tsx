import type { Metadata } from 'next';
import { ForgotPasswordForm } from '@/components/auth/password-forms';

export const metadata: Metadata = { title: 'Reset your password', robots: { index: false } };

export default function ForgotPasswordPage() {
  return (
    <>
      <h1 className="text-[26px] font-bold tracking-tight text-ink">Reset your password</h1>
      <p className="mb-6 mt-1 text-[15px] text-muted">
        Enter your account email and we’ll send you a link.
      </p>
      <ForgotPasswordForm />
    </>
  );
}
