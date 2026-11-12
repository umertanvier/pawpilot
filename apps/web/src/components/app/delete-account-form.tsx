'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { apiFetch, ApiClientError } from '@/lib/api-client';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { ConfirmDialog } from '../ui/confirm-dialog';
import { TextField } from '../ui/field';
import { useReauthGuard } from './reauth-dialog';

export function DeleteAccountForm({
  ownedHouseholds,
}: {
  ownedHouseholds: { id: string; name: string }[];
}) {
  const router = useRouter();
  const { guard, dialog } = useReauthGuard();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await guard(async () => {
        try {
          await apiFetch('/me/deletion', {
            body: {
              confirmText: typed,
              householdActions: ownedHouseholds.map((h) => ({
                householdId: h.id,
                action: 'delete',
              })),
            },
          });
          router.replace('/sign-in?error=signed_out');
        } catch (e) {
          if (e instanceof ApiClientError && e.code === 'REAUTH_REQUIRED') throw e;
          setError(e instanceof ApiClientError ? e.message : 'Please try again.');
        }
      });
    } finally {
      setBusy(false);
      setOpen(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {dialog}
      {error && <Alert tone="danger">{error}</Alert>}
      <ul className="list-disc space-y-1.5 pl-5 text-[15px] leading-6 text-ink">
        <li>You’ll be signed out on every device right away.</li>
        <li>
          After 7 days, your profile
          {ownedHouseholds.length
            ? `, the household “${ownedHouseholds.map((h) => h.name).join('”, “')}”`
            : ''}{' '}
          and everything in it are permanently deleted.
        </li>
        <li>Changed your mind? Sign back in within 7 days and choose “Keep my account”.</li>
        <li>
          If you pay through the App Store or Google Play, cancel the subscription there too —
          deleting your account doesn’t stop store billing.
        </li>
      </ul>
      <div>
        <Button variant="danger" onClick={() => setOpen(true)}>
          Delete my account
        </Button>
      </div>
      <ConfirmDialog
        open={open}
        title="Delete your account?"
        confirmLabel="Delete account"
        loading={busy}
        confirmDisabled={typed !== 'DELETE'}
        onConfirm={confirm}
        onClose={() => {
          setOpen(false);
          setTyped('');
        }}
      >
        <p className="mb-4">
          This can’t be undone after 7 days. Type <strong className="text-ink">DELETE</strong> to
          confirm.
        </p>
        <TextField
          label="Type DELETE"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          autoComplete="off"
        />
      </ConfirmDialog>
    </div>
  );
}
