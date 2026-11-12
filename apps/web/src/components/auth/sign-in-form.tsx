'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { signInSchema } from '@pawpilot/shared';
import { apiFetch } from '@/lib/api-client';
import { useSubmit } from '@/lib/use-submit';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { TextField } from '../ui/field';
import { OAuthButtons } from './oauth-buttons';

export function SignInForm({ next, notice }: { next: string; notice?: string }) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [resent, setResent] = useState(false);
  const { submit, pending, fieldErrors, formError } = useSubmit(signInSchema, (input) =>
    apiFetch('/auth/signin', { body: input }),
  );

  return (
    <div className="flex flex-col gap-5">
      {notice && <Alert tone="warning">{notice}</Alert>}
      <OAuthButtons next={next} />
      <form
        noValidate
        className="flex flex-col gap-5"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const ok = await submit({ email: f.get('email'), password: f.get('password') });
          if (ok) {
            router.replace(next);
            router.refresh();
          }
        }}
      >
        {formError && (
          <Alert tone="danger">
            {formError.message}
            {formError.code === 'EMAIL_NOT_VERIFIED' && !resent && (
              <button
                type="button"
                className="ml-1 font-semibold underline"
                onClick={async () => {
                  await apiFetch('/auth/resend-verification', { body: { email } }).catch(() => {});
                  setResent(true);
                }}
              >
                Send the link again
              </button>
            )}
          </Alert>
        )}
        {resent && (
          <Alert tone="success">If that account needs verifying, a new link is on its way.</Alert>
        )}
        <TextField
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          required
          error={fieldErrors.email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <TextField
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          error={fieldErrors.password}
        />
        <div className="-mt-2 text-right">
          <Link
            href="/forgot-password"
            className="text-sm font-semibold text-primary-strong hover:underline"
          >
            Forgot your password?
          </Link>
        </div>
        <Button type="submit" loading={pending} className="w-full">
          Sign in
        </Button>
      </form>
      <p className="text-center text-[15px] text-muted">
        New to PawPilot?{' '}
        <Link href="/sign-up" className="font-semibold text-primary-strong hover:underline">
          Create an account
        </Link>
      </p>
    </div>
  );
}
