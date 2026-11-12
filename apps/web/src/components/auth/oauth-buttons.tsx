'use client';
import { useState } from 'react';
import { oauthProviders, supabaseBrowser } from '@/lib/supabase-browser';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';

/** Shown only when a provider has been configured — no dead buttons. */
export function OAuthButtons({ next }: { next: string }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const providers = (['apple', 'google'] as const).filter((p) => oauthProviders[p]);
  if (!providers.length) return null;

  async function go(provider: 'google' | 'apple') {
    const supabase = supabaseBrowser();
    if (!supabase) return setError('Sign-in is not set up yet.');
    setBusy(provider);
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`,
      },
    });
    if (error) {
      setBusy(null);
      setError('We couldn’t start that sign-in. Please try again.');
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {error && <Alert tone="danger">{error}</Alert>}
      {providers.map((p) => (
        <Button
          key={p}
          type="button"
          variant="secondary"
          loading={busy === p}
          onClick={() => go(p)}
          className="w-full"
        >
          Continue with {p === 'apple' ? 'Apple' : 'Google'}
        </Button>
      ))}
      <div className="my-1 flex items-center gap-3 text-sm text-muted">
        <span className="h-px flex-1 bg-line" /> or use email{' '}
        <span className="h-px flex-1 bg-line" />
      </div>
    </div>
  );
}
