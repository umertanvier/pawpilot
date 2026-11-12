/** Public configuration only. Never put secret keys in the app. */
export const env = {
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? '',
  supabaseKey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '',
  apiBaseUrl: (process.env.EXPO_PUBLIC_API_BASE_URL ?? 'http://localhost:3000').replace(/\/$/, ''),
  googleEnabled: process.env.EXPO_PUBLIC_AUTH_GOOGLE_ENABLED === 'true',
  appleEnabled: process.env.EXPO_PUBLIC_AUTH_APPLE_ENABLED === 'true',
};

export const isConfigured = Boolean(env.supabaseUrl && env.supabaseKey);
