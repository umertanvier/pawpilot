import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { AppError } from '@pawpilot/shared';
import { adminConfigured, env, supabaseConfigured } from './env';

function assertConfigured() {
  if (!supabaseConfigured()) {
    throw new AppError('NOT_CONFIGURED', 'Sign-in is not set up yet. (Supabase keys are missing.)');
  }
}

/**
 * Supabase client bound to the browser's HTTP-only session cookies (website only).
 * Use for sign-in/out and session-bound auth calls.
 */
export async function createCookieClient(): Promise<SupabaseClient> {
  assertConfigured();
  const cookieStore = await cookies();
  return createServerClient(env.supabaseUrl, env.supabasePublishableKey, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (toSet) => {
        try {
          for (const { name, value, options } of toSet) cookieStore.set(name, value, options);
        } catch {
          // Called from a Server Component render — cookies are refreshed by the proxy instead.
        }
      },
    },
  });
}

/** Stateless client (no session persisted) — for verifying a password during re-auth, sign-up, resets. */
export function createStatelessClient(): SupabaseClient {
  assertConfigured();
  return createClient(env.supabaseUrl, env.supabasePublishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

/** Admin client using the SECRET key. Server-only, allow-listed uses (sign-out-all, purge). */
export function createAdminClient(): SupabaseClient {
  if (!adminConfigured())
    throw new AppError('NOT_CONFIGURED', 'Server admin access is not set up yet.');
  return createClient(env.supabaseUrl, env.supabaseSecretKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
