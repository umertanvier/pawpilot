'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  PASSWORD_STRENGTH_LABEL,
  deviceTimeZone,
  passwordStrength,
  signUpSchema,
} from '@pawpilot/shared';
import { apiFetch } from '@/lib/api-client';
import { useSubmit } from '@/lib/use-submit';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { CheckboxField, TextField } from '../ui/field';
import { OAuthButtons } from './oauth-buttons';

export function SignUpForm({ next = '/welcome' }: { next?: string }) {
  const router = useRouter();
  const [pw, setPw] = useState('');
  const strength = passwordStrength(pw);
  const { submit, pending, fieldErrors, formError } = useSubmit(signUpSchema, (input) =>
    apiFetch('/auth/signup', { body: { ...input, timezone: deviceTimeZone() } }),
  );

  return (
    <div className="flex flex-col gap-5">
      <OAuthButtons next={next} />
      <form
        noValidate
        className="flex flex-col gap-5"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const email = String(f.get('email') ?? '');
          const ok = await submit({
            fullName: f.get('fullName'),
            email,
            password: f.get('password'),
            ageConfirmed: f.get('ageConfirmed') === 'on',
            termsAccepted: f.get('termsAccepted') === 'on',
          });
          if (ok)
            router.push(`/check-email?email=${encodeURIComponent(email.trim().toLowerCase())}`);
        }}
      >
        {formError && <Alert tone="danger">{formError.message}</Alert>}
        <TextField
          label="Your name"
          name="fullName"
          autoComplete="name"
          required
          error={fieldErrors.fullName}
        />
        <TextField
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          required
          error={fieldErrors.email}
        />
        <TextField
          label="Password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          value={pw}
          onChange={(e) => setPw(e.target.value)}
          error={fieldErrors.password}
          hint={
            pw
              ? `Strength: ${PASSWORD_STRENGTH_LABEL[strength]}`
              : 'At least 10 characters. A short phrase works well.'
          }
        />
        <CheckboxField
          name="ageConfirmed"
          label="I’m 18 or older."
          error={fieldErrors.ageConfirmed}
        />
        <CheckboxField
          name="termsAccepted"
          error={fieldErrors.termsAccepted}
          label={
            <>
              I agree to the{' '}
              <Link className="font-semibold text-primary-strong underline" href="/terms">
                Terms
              </Link>{' '}
              and{' '}
              <Link className="font-semibold text-primary-strong underline" href="/privacy">
                Privacy Policy
              </Link>
              .
            </>
          }
        />
        <Button type="submit" loading={pending} className="w-full">
          Create account
        </Button>
      </form>
      <p className="text-center text-[15px] text-muted">
        Already have an account?{' '}
        <Link
          href={next === '/welcome' ? '/sign-in' : `/sign-in?next=${encodeURIComponent(next)}`}
          className="font-semibold text-primary-strong hover:underline"
        >
          Sign in
        </Link>
      </p>
    </div>
  );
}
