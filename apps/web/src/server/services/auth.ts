import 'server-only';
import { AppError, type SignInInput, type SignUpInput } from '@pawpilot/shared';
import type { AuthContext } from '../auth';
import { env } from '../env';
import { createCookieClient, createStatelessClient } from '../supabase';
import { markReauthenticated } from './account';

/**
 * Authentication flows (Module 1). Messages are deliberately generic so nobody can use
 * them to discover which email addresses have accounts.
 */

export const CHECK_EMAIL_MESSAGE =
  'If that address can be used, we’ve sent an email with a link. Please check your inbox (and spam folder).';

function redirectUrl(path: string) {
  return new URL(path, env.appBaseUrl).toString();
}

export async function signUp(input: SignUpInput, timezone: string | undefined): Promise<void> {
  const supabase = createStatelessClient();
  const now = new Date().toISOString();
  const { error } = await supabase.auth.signUp({
    email: input.email,
    password: input.password,
    options: {
      emailRedirectTo: redirectUrl('/auth/confirm?next=/welcome'),
      data: { full_name: input.fullName, timezone, age_confirmed_at: now, terms_accepted_at: now },
    },
  });
  if (error) {
    // Weak/leaked password is the only error worth surfacing; everything else stays generic.
    if (/password/i.test(error.message) && error.status === 422) {
      throw new AppError('VALIDATION_FAILED', undefined, {
        fields: {
          password:
            'Please choose a stronger password. This one is too common or was found in a data breach.',
        },
      });
    }
    if (error.status === 429) throw new AppError('RATE_LIMITED');
    // Duplicate emails etc. → same generic success to avoid account enumeration.
  }
}

export async function signInWithPassword(input: SignInInput): Promise<void> {
  const supabase = await createCookieClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: input.email,
    password: input.password,
  });
  if (error) {
    if (error.code === 'email_not_confirmed') throw new AppError('EMAIL_NOT_VERIFIED');
    if (error.status === 429) throw new AppError('RATE_LIMITED');
    throw new AppError('UNAUTHENTICATED', 'That email and password don’t match. Please try again.');
  }
}

export async function signOut(scope: 'local' | 'global' = 'local'): Promise<void> {
  const supabase = await createCookieClient();
  await supabase.auth.signOut({ scope });
}

export async function sendPasswordReset(email: string): Promise<void> {
  const supabase = createStatelessClient();
  await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: redirectUrl('/auth/confirm?next=/reset-password'),
  });
  // Always succeed from the caller's point of view.
}

export async function resendVerification(email: string): Promise<void> {
  const supabase = createStatelessClient();
  await supabase.auth.resend({
    type: 'signup',
    email,
    options: { emailRedirectTo: redirectUrl('/auth/confirm?next=/welcome') },
  });
}

/** Set a new password for the signed-in (or recovery-session) web user. */
export async function updatePasswordWithSession(password: string): Promise<void> {
  const supabase = await createCookieClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    if (error.code === 'same_password')
      throw new AppError('VALIDATION_FAILED', undefined, {
        fields: { password: 'Please choose a different password from your current one.' },
      });
    if (error.code === 'weak_password')
      throw new AppError('VALIDATION_FAILED', undefined, {
        fields: { password: 'Please choose a stronger password.' },
      });
    if (error.code === 'reauthentication_needed') throw new AppError('REAUTH_REQUIRED');
    throw new AppError('UNAUTHENTICATED', 'Your reset link has expired. Please request a new one.');
  }
}

/** Request an email-change confirmation (sent to both old and new addresses). */
export async function requestEmailChange(newEmail: string): Promise<void> {
  const supabase = await createCookieClient();
  const { error } = await supabase.auth.updateUser(
    { email: newEmail },
    { emailRedirectTo: redirectUrl('/auth/confirm?next=/settings/security') },
  );
  if (error && error.status === 429) throw new AppError('RATE_LIMITED');
  if (error && error.code !== 'email_exists') throw new AppError('UPSTREAM_UNAVAILABLE');
}

/** Confirm identity with the current password (works for web and mobile callers). */
export async function reauthWithPassword(ctx: AuthContext, password: string): Promise<void> {
  if (!ctx.email) throw new AppError('VALIDATION_FAILED', 'Please use the emailed code instead.');
  const supabase = createStatelessClient();
  const { error } = await supabase.auth.signInWithPassword({ email: ctx.email, password });
  if (error) throw new AppError('UNAUTHENTICATED', 'That password is not correct.');
  // The check created a throwaway session — end it right away.
  await supabase.auth.signOut({ scope: 'local' });
  await markReauthenticated(ctx);
}

/** For accounts without a password (Google/Apple sign-in): email a 6-digit code. */
export async function sendReauthCode(ctx: AuthContext): Promise<void> {
  const supabase = createStatelessClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: ctx.email,
    options: { shouldCreateUser: false },
  });
  if (error && error.status === 429) throw new AppError('RATE_LIMITED');
}

export async function reauthWithCode(ctx: AuthContext, code: string): Promise<void> {
  const supabase = createStatelessClient();
  const { data, error } = await supabase.auth.verifyOtp({
    email: ctx.email,
    token: code,
    type: 'email',
  });
  if (error || data.user?.id !== ctx.userId)
    throw new AppError('UNAUTHENTICATED', 'That code is not correct or has expired.');
  await supabase.auth.signOut({ scope: 'local' });
  await markReauthenticated(ctx);
}
