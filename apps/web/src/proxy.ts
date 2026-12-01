import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

/**
 * Runs before matching requests:
 *  1. Keeps the Supabase session cookie fresh (token refresh).
 *  2. Optimistically sends signed-out visitors away from app pages.
 * Real authorization always happens again on the server and in the database.
 */
const APP_PREFIXES = [
  '/dashboard',
  '/settings',
  '/welcome',
  '/pets',
  '/contacts',
  '/inbox',
  '/assistant',
  '/health',
  '/calendar',
  '/notifications',
  '/family',
  '/sitter',
  '/wallet',
  '/vet-bills',
  '/admin',
  '/search',
];

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const isAppPage = APP_PREFIXES.some((p) => request.nextUrl.pathname.startsWith(p));

  if (!url || !key) {
    if (isAppPage)
      return NextResponse.redirect(new URL('/sign-in?error=not_configured', request.url));
    return response;
  }

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet) => {
        for (const { name, value } of toSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of toSet) response.cookies.set(name, value, options);
      },
    },
  });

  const { data } = await supabase.auth.getClaims();
  if (isAppPage && !data?.claims) {
    const signIn = new URL('/sign-in', request.url);
    signIn.searchParams.set('next', request.nextUrl.pathname);
    return NextResponse.redirect(signIn);
  }
  return response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|icon.svg|robots.txt|sitemap.xml|api/v1/health).*)',
  ],
};
