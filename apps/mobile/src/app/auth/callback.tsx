import { Redirect } from 'expo-router';

/** Deep-link landing for OAuth returns; the session is handled by social-auth.ts. */
export default function AuthCallback() {
  return <Redirect href="/" />;
}
