'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase-browser';

type State = { kind: 'working' } | { kind: 'failed'; message: string };

const EXPIRED = 'That link has expired or was already used. Please sign in, or request a new link.';

/** Returns an error message, or null after starting the move to `next`. */
async function finish(next: string): Promise<string | null> {
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  // Remove the tokens from the address bar and history straight away.
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
  const access = hash.get('access_token');
  const refresh = hash.get('refresh_token');
  if (!access || !refresh) {
    const code = hash.get('error_code');
    return code && code !== 'otp_expired'
      ? 'We couldn’t open that link. Please sign in, or request a new link.'
      : EXPIRED;
  }
  const supabase = supabaseBrowser();
  if (!supabase) return 'Sign-in isn’t set up on this server yet.';
  try {
    const { error } = await supabase.auth.setSession({
      access_token: access,
      refresh_token: refresh,
    });
    if (error) return EXPIRED;
  } catch {
    return EXPIRED;
  }
  // Full navigation so the server sees the new session cookie.
  window.location.replace(next);
  return null;
}

/** Reads the tokens after "#", stores the session cookie and moves on. */
export function FinishLink({ next }: { next: string }) {
  const [state, setState] = useState<State>({ kind: 'working' });

  const started = useRef(false);

  useEffect(() => {
    // The tokens can be read only once (they are wiped from the address bar), so run once.
    if (started.current) return;
    started.current = true;
    finish(next).then((message) => {
      if (message) setState({ kind: 'failed', message });
    });
  }, [next]);

  if (state.kind === 'working') {
    return (
      <div className="flex flex-col gap-2" role="status" aria-live="polite">
        <h1 className="text-[26px] font-bold tracking-tight text-ink">Opening your link…</h1>
        <p className="text-[15px] text-muted">This takes a second.</p>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-[26px] font-bold tracking-tight text-ink">That link didn’t work</h1>
      <p role="alert" className="text-[15px] leading-6 text-muted">
        {state.message}
      </p>
      <Link
        href="/sign-in"
        className="text-[15px] font-semibold text-primary-strong hover:underline"
      >
        Go to sign in
      </Link>
    </div>
  );
}
