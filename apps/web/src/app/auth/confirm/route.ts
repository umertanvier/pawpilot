import type { EmailOtpType } from '@supabase/supabase-js';
import { NextResponse, type NextRequest } from 'next/server';
import { createCookieClient } from '@/server/supabase';
import { safeNextPath } from '@/lib/safe-redirect';

/**
 * Landing point for links in our emails (verify email, reset password, confirm email change).
 * Supabase email templates must link to: {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=<type>&next=...
 */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const tokenHash = url.searchParams.get('token_hash');
  const type = url.searchParams.get('type') as EmailOtpType | null;
  const next = safeNextPath(url.searchParams.get('next'), '/welcome');

  if (tokenHash && type) {
    try {
      const supabase = await createCookieClient();
      const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
      if (!error) return NextResponse.redirect(new URL(next, url.origin));
    } catch {
      // fall through to the friendly error
    }
  }
  return NextResponse.redirect(new URL('/sign-in?error=link_invalid', url.origin));
}
