'use client';
import { createBrowserClient } from '@supabase/ssr';

/** Browser Supabase client — used only to start Google/Apple sign-in redirects. */
export function supabaseBrowser() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  return createBrowserClient(url, key);
}

export const oauthProviders = {
  google: process.env.NEXT_PUBLIC_AUTH_GOOGLE_ENABLED === 'true',
  apple: process.env.NEXT_PUBLIC_AUTH_APPLE_ENABLED === 'true',
};
