'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  PASSWORD_STRENGTH_LABEL,
  forgotPasswordSchema,
  passwordStrength,
  resetPasswordSchema,
} from '@pawpilot/shared';
import { apiFetch } from '@/lib/api-client';
import { useSubmit } from '@/lib/use-submit';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { TextField } from '../ui/field';

export function ForgotPasswordForm() {
  const [done, setDone] = useState(false);
  const { submit, pending, fieldErrors, formError } = useSubmit(forgotPasswordSchema, (input) =>
    apiFetch('/auth/password/forgot', { body: input }),
  );
  if (done) {
    return (
      <Alert tone="success" title="Check your email">
        If there’s an account for that address, we’ve sent a link to reset your password. The link
        works for one hour.
      </Alert>
    );
  }
  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await submit({ email: new FormData(e.currentTarget).get('email') })) setDone(true);
      }}
    >
      {formError && <Alert tone="danger">{formError.message}</Alert>}
      <TextField
        label="Email"
        name="email"
        type="email"
        autoComplete="email"
        error={fieldErrors.email}
      />
      <Button type="submit" loading={pending} className="w-full">
        Email me a reset link
      </Button>
      <Link
        href="/sign-in"
        className="text-center text-[15px] font-semibold text-primary-strong hover:underline"
      >
        Back to sign in
      </Link>
    </form>
  );
}

export function ResetPasswordForm() {
  const router = useRouter();
  const [pw, setPw] = useState('');
  const { submit, pending, fieldErrors, formError } = useSubmit(resetPasswordSchema, (input) =>
    apiFetch('/auth/password/reset', { body: input }),
  );
  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        if (
          await submit({ password: f.get('password'), confirmPassword: f.get('confirmPassword') })
        ) {
          router.replace('/dashboard?notice=password_updated');
        }
      }}
    >
      {formError && (
        <Alert tone="danger">
          {formError.code === 'UNAUTHENTICATED'
            ? 'This reset link has expired.'
            : formError.message}{' '}
          {formError.code === 'UNAUTHENTICATED' && (
            <Link href="/forgot-password" className="font-semibold underline">
              Request a new link
            </Link>
          )}
        </Alert>
      )}
      <TextField
        label="New password"
        name="password"
        type="password"
        autoComplete="new-password"
        value={pw}
        onChange={(e) => setPw(e.target.value)}
        error={fieldErrors.password}
        hint={
          pw
            ? `Strength: ${PASSWORD_STRENGTH_LABEL[passwordStrength(pw)]}`
            : 'At least 10 characters.'
        }
      />
      <TextField
        label="Confirm new password"
        name="confirmPassword"
        type="password"
        autoComplete="new-password"
        error={fieldErrors.confirmPassword}
      />
      <Button type="submit" loading={pending} className="w-full">
        Save new password
      </Button>
    </form>
  );
}
