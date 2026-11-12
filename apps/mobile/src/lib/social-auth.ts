import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import { env } from './env';
import { supabase } from './supabase';

export const socialProviders = {
  apple: env.appleEnabled && Platform.OS === 'ios',
  google: env.googleEnabled,
};

/** Native Sign in with Apple → Supabase session (nonce-protected). */
export async function signInWithApple(): Promise<'ok' | 'cancelled'> {
  if (!supabase) throw new Error('not configured');
  const rawNonce = Crypto.randomUUID();
  const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
  try {
    const cred = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
      nonce: hashedNonce,
    });
    if (!cred.identityToken) throw new Error('No identity token');
    const { error } = await supabase.auth.signInWithIdToken({
      provider: 'apple',
      token: cred.identityToken,
      nonce: rawNonce,
    });
    if (error) throw error;
    return 'ok';
  } catch (e) {
    if (
      typeof e === 'object' &&
      e &&
      'code' in e &&
      (e as { code: string }).code === 'ERR_REQUEST_CANCELED'
    )
      return 'cancelled';
    throw e;
  }
}

/** Google via the system browser with PKCE; the code returns to pawpilot://auth/callback. */
export async function signInWithGoogle(): Promise<'ok' | 'cancelled'> {
  if (!supabase) throw new Error('not configured');
  const redirectTo = Linking.createURL('auth/callback');
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo, skipBrowserRedirect: true },
  });
  if (error || !data.url) throw error ?? new Error('No URL');
  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== 'success') return 'cancelled';
  const code = new URL(result.url).searchParams.get('code');
  if (!code) throw new Error('No code');
  const { error: exErr } = await supabase.auth.exchangeCodeForSession(code);
  if (exErr) throw exErr;
  return 'ok';
}
