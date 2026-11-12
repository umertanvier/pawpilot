import 'server-only';
import { AppError } from '@pawpilot/shared';
import { createCookieClient, createStatelessClient } from './supabase';

/** The verified identity of the caller. Never built from unverified client data. */
export interface AuthContext {
  userId: string;
  email: string;
  via: 'cookie' | 'bearer';
  /** Seconds since epoch when the user last authenticated (from the JWT `iat`/`amr`). */
  authenticatedAt?: number;
}

type Verifier = (req: Request | null) => Promise<AuthContext | null>;

function fromClaims(
  claims: Record<string, unknown> | undefined,
  via: AuthContext['via'],
): AuthContext | null {
  if (!claims || typeof claims.sub !== 'string') return null;
  if (claims.role !== 'authenticated') return null;
  const amr = Array.isArray(claims.amr) ? claims.amr : [];
  const times = amr
    .map((a) =>
      typeof a === 'object' && a && 'timestamp' in a
        ? Number((a as { timestamp: number }).timestamp)
        : NaN,
    )
    .filter((n) => Number.isFinite(n));
  return {
    userId: claims.sub,
    email: typeof claims.email === 'string' ? claims.email : '',
    via,
    authenticatedAt: times.length ? Math.max(...times) : undefined,
  };
}

const defaultVerifier: Verifier = async (req) => {
  const header = req?.headers.get('authorization') ?? '';
  if (header.toLowerCase().startsWith('bearer ')) {
    // Mobile apps send the Supabase access token. getClaims() verifies its signature.
    const token = header.slice(7).trim();
    const { data, error } = await createStatelessClient().auth.getClaims(token);
    if (error || !data) return null;
    return fromClaims(data.claims as Record<string, unknown>, 'bearer');
  }
  const supabase = await createCookieClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data) return null;
  return fromClaims(data.claims as Record<string, unknown>, 'cookie');
};

let verifier: Verifier = defaultVerifier;

/** Tests only: replace token verification with a fake. */
export function setAuthVerifierForTests(v: Verifier | null) {
  verifier = v ?? defaultVerifier;
}

export async function getAuth(req: Request | null = null): Promise<AuthContext | null> {
  try {
    return await verifier(req);
  } catch (e) {
    if (e instanceof AppError) throw e;
    return null;
  }
}

export async function requireAuth(req: Request | null = null): Promise<AuthContext> {
  const ctx = await getAuth(req);
  if (!ctx) throw new AppError('UNAUTHENTICATED');
  return ctx;
}
