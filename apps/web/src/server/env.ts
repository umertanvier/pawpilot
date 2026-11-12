import 'server-only';

/**
 * Server environment. Secrets are read ONLY here (never imported by client components).
 * Missing configuration does not crash the site: public pages still work, and features that
 * need a service return a clear "not set up yet" error (NOT_CONFIGURED).
 */
export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  appBaseUrl:
    process.env.APP_BASE_URL ?? process.env.NEXT_PUBLIC_APP_BASE_URL ?? 'http://localhost:3000',
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
  supabasePublishableKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '',
  supabaseSecretKey: process.env.SUPABASE_SECRET_KEY ?? '',
  databaseUrl: process.env.DATABASE_URL ?? '',
  upstashUrl: process.env.UPSTASH_REDIS_REST_URL ?? '',
  upstashToken: process.env.UPSTASH_REDIS_REST_TOKEN ?? '',
} as const;

export const isProduction = env.nodeEnv === 'production';

export function supabaseConfigured(): boolean {
  return Boolean(env.supabaseUrl && env.supabasePublishableKey);
}

export function adminConfigured(): boolean {
  return supabaseConfigured() && Boolean(env.supabaseSecretKey);
}

export function databaseConfigured(): boolean {
  return Boolean(env.databaseUrl);
}
