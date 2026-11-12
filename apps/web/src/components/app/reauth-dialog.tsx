'use client';
import { useEffect, useRef, useState } from 'react';
import { apiFetch, ApiClientError } from '@/lib/api-client';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { TextField } from '../ui/field';

/**
 * "Confirm it's you" before a sensitive action. Password, or a 6-digit emailed code for
 * accounts that use Google/Apple sign-in. Valid for 10 minutes on the server.
 */
export function ReauthDialog({
  open,
  onDone,
  onCancel,
}: {
  open: boolean;
  onDone: () => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<'password' | 'code'>('password');
  const [codeSent, setCodeSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  async function send(body: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    try {
      await apiFetch('/auth/reauth', { body });
      return true;
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : 'Please try again.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={ref}
      onClose={onCancel}
      aria-labelledby="reauth-title"
      className="m-auto w-[min(92vw,440px)] rounded-xl bg-surface p-0 text-ink shadow-raised backdrop:bg-black/40"
    >
      <form
        className="flex flex-col gap-4 p-6"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const ok =
            mode === 'password'
              ? await send({ password: f.get('password') })
              : await send({ code: f.get('code') });
          if (ok) onDone();
        }}
      >
        <h2 id="reauth-title" className="text-xl font-bold tracking-tight">
          Confirm it’s you
        </h2>
        <p className="text-[15px] text-muted">
          For your security, confirm your identity before making this change.
        </p>
        {error && <Alert tone="danger">{error}</Alert>}
        {mode === 'password' ? (
          <TextField
            label="Current password"
            name="password"
            type="password"
            autoComplete="current-password"
            autoFocus
          />
        ) : codeSent ? (
          <TextField
            label="6-digit code from your email"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            autoFocus
          />
        ) : (
          <Button
            type="button"
            variant="secondary"
            loading={busy}
            onClick={async () => setCodeSent(await send({ sendCode: true }))}
          >
            Email me a code
          </Button>
        )}
        <button
          type="button"
          className="self-start text-sm font-semibold text-primary-strong underline"
          onClick={() => {
            setMode(mode === 'password' ? 'code' : 'password');
            setError(null);
          }}
        >
          {mode === 'password'
            ? 'I sign in with Google or Apple — email me a code instead'
            : 'Use my password instead'}
        </button>
        <div className="mt-2 flex justify-end gap-3">
          <Button type="button" variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          {(mode === 'password' || codeSent) && (
            <Button type="submit" loading={busy}>
              Confirm
            </Button>
          )}
        </div>
      </form>
    </dialog>
  );
}

/** Wrap an action: if the server says REAUTH_REQUIRED, ask the user, then retry once. */
export function useReauthGuard() {
  const [pending, setPending] = useState<null | { run: () => Promise<void> }>(null);
  async function guard(action: () => Promise<void>) {
    try {
      await action();
    } catch (e) {
      if (e instanceof ApiClientError && e.code === 'REAUTH_REQUIRED') setPending({ run: action });
      else throw e;
    }
  }
  const dialog = (
    <ReauthDialog
      open={pending !== null}
      onCancel={() => setPending(null)}
      onDone={async () => {
        const p = pending;
        setPending(null);
        await p?.run().catch(() => {});
      }}
    />
  );
  return { guard, dialog };
}
