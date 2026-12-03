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
  // AI (Phase 3). No key = AI features say "not set up yet"; uploads still work.
  openaiApiKey: process.env.OPENAI_API_KEY ?? '',
  openaiBaseUrl: (process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1').replace(/\/$/, ''),
  aiModelExtract: process.env.AI_MODEL_EXTRACT || 'gpt-6-luna',
  aiModelExtractStrong: process.env.AI_MODEL_EXTRACT_STRONG || 'gpt-6.1-terra',
  aiModelAssistant: process.env.AI_MODEL_ASSISTANT || 'gpt-6-luna',
  aiModelEmbedding: process.env.AI_MODEL_EMBEDDING || 'text-embedding-3-small',
  aiDailySpendLimitUsd: Number(process.env.AI_DAILY_SPEND_LIMIT_USD ?? '5') || 5,
  aiMonthlySpendLimitUsd: Number(process.env.AI_MONTHLY_SPEND_LIMIT_USD ?? '10') || 10,
  /** Secret the scheduler sends when it asks the server to run background jobs. */
  cronSecret: process.env.CRON_SECRET ?? '',
  // Notifications (Phase 4). Push goes through Expo's free push service; email through Resend.
  expoPushUrl: (process.env.EXPO_PUSH_URL || 'https://exp.host/--/api/v2/push').replace(/\/$/, ''),
  expoAccessToken: process.env.EXPO_ACCESS_TOKEN ?? '',
  resendApiKey: process.env.RESEND_API_KEY ?? '',
  resendBaseUrl: (process.env.RESEND_BASE_URL || 'https://api.resend.com').replace(/\/$/, ''),
  emailFrom: process.env.EMAIL_FROM ?? '',
  // Subscriptions (Phase 8) — RevenueCat in front of the App Store, Google Play and Paddle.
  revenuecatWebhookAuth: process.env.REVENUECAT_WEBHOOK_AUTH ?? '',
  revenuecatSecretKey: process.env.REVENUECAT_SECRET_API_KEY ?? '',
  revenuecatApiBase: (process.env.REVENUECAT_API_BASE || 'https://api.revenuecat.com').replace(
    /\/$/,
    '',
  ),
  revenuecatWebApiKey: process.env.NEXT_PUBLIC_REVENUECAT_WEB_API_KEY ?? '',
  revenuecatAllowSandbox: process.env.REVENUECAT_ALLOW_SANDBOX
    ? process.env.REVENUECAT_ALLOW_SANDBOX === 'true'
    : process.env.NODE_ENV !== 'production',
} as const;

export function emailConfigured(): boolean {
  return Boolean(env.resendApiKey && env.emailFrom);
}

/** Webhooks can be received (RevenueCat → server). */
export function billingWebhookConfigured(): boolean {
  return Boolean(env.revenuecatWebhookAuth);
}

export function aiConfigured(): boolean {
  return Boolean(env.openaiApiKey);
}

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
