import { NextResponse, type NextRequest } from 'next/server';
import { createCookieClient } from '@/server/supabase';
import { safeNextPath } from '@/lib/safe-redirect';

/** OAuth (Google / Apple) return point: exchanges the one-time code for a session cookie. */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const code = url.searchParams.get('code');
  const next = safeNextPath(url.searchParams.get('next'), '/dashboard');
  if (code) {
    try {
      const supabase = await createCookieClient();
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) return NextResponse.redirect(new URL(next, url.origin));
    } catch {
      // fall through
    }
  }
  return NextResponse.redirect(new URL('/sign-in?error=oauth_failed', url.origin));
}
