'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ApiClientError, apiFetch } from '@/lib/api-client';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { ConfirmDialog } from '../ui/confirm-dialog';

type Resolution = 'kept_both' | 'removed_new' | 'removed_existing';

export function DuplicateActions({ docId, dupId, newTitle, oldTitle, oldId }: { docId: string; dupId: string; newTitle: string; oldTitle: string; oldId: string }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState<Resolution | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function resolve(resolution: Resolution) {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/documents/${docId}/duplicates/${dupId}`, { body: { resolution } });
      router.replace(resolution === 'removed_new' ? `/inbox/${oldId}?resolved=1` : `/inbox/${docId}?resolved=1`);
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : 'That didn’t work. Please try again.');
      setBusy(false);
      setConfirm(null);
    }
  }
  return (
    <div className="flex flex-col gap-3">
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" loading={busy && !confirm} onClick={() => resolve('kept_both')}>
          Keep both
        </Button>
        <Button variant="ghost" onClick={() => setConfirm('removed_new')}>
          Delete the new one
        </Button>
        <Button variant="ghost" onClick={() => setConfirm('removed_existing')}>
          Delete the older one
        </Button>
      </div>
      <ConfirmDialog
        open={confirm !== null}
        title={`Delete “${confirm === 'removed_new' ? newTitle : oldTitle}”?`}
        confirmLabel="Delete forever"
        loading={busy}
        onClose={() => setConfirm(null)}
        onConfirm={() => confirm && resolve(confirm)}
      >
        The file and everything PawPilot read from it will be removed. This can’t be undone.
      </ConfirmDialog>
    </div>
  );
}
