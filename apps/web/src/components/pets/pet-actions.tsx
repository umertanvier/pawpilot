'use client';
import { Archive, ArchiveRestore, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { PetDto } from '@pawpilot/shared';
import { apiFetch, ApiClientError } from '@/lib/api-client';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { ConfirmDialog } from '../ui/confirm-dialog';
import { TextField } from '../ui/field';

export function PetActions({ pet }: { pet: PetDto }) {
  const router = useRouter();
  const [open, setOpen] = useState<null | 'archive' | 'delete'>(null);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!pet.permissions.delete) return null;

  async function run(fn: () => Promise<unknown>, after: () => void) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      after();
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : 'Please try again.');
    } finally {
      setBusy(false);
      setOpen(null);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="flex flex-wrap gap-3">
        {pet.archivedAt ? (
          <Button
            variant="secondary"
            icon={<ArchiveRestore className="size-4" aria-hidden />}
            loading={busy}
            onClick={() =>
              run(
                () => apiFetch(`/pets/${pet.id}/unarchive`, { body: {} }),
                () => router.refresh(),
              )
            }
          >
            Restore {pet.name}
          </Button>
        ) : (
          <Button
            variant="secondary"
            icon={<Archive className="size-4" aria-hidden />}
            onClick={() => setOpen('archive')}
          >
            Archive
          </Button>
        )}
        <Button
          variant="ghost"
          icon={<Trash2 className="size-4" aria-hidden />}
          onClick={() => setOpen('delete')}
          className="text-danger"
        >
          Delete permanently
        </Button>
      </div>
      <ConfirmDialog
        open={open === 'archive'}
        title={`Archive ${pet.name}?`}
        confirmLabel="Archive"
        tone="primary"
        loading={busy}
        onClose={() => setOpen(null)}
        onConfirm={() =>
          run(
            () => apiFetch(`/pets/${pet.id}/archive`, { body: {} }),
            () => {
              router.push('/pets?archived=1');
              router.refresh();
            },
          )
        }
      >
        Archived pets are hidden from everyday views and reminders, but all their records are kept.
        You can restore {pet.name} at any time.
      </ConfirmDialog>
      <ConfirmDialog
        open={open === 'delete'}
        title={`Delete ${pet.name} permanently?`}
        confirmLabel="Delete forever"
        loading={busy}
        confirmDisabled={typed.trim().toLowerCase() !== pet.name.trim().toLowerCase()}
        onClose={() => {
          setOpen(null);
          setTyped('');
        }}
        onConfirm={() =>
          run(
            () => apiFetch(`/pets/${pet.id}`, { method: 'DELETE', body: { confirmName: typed } }),
            () => {
              router.push('/pets');
              router.refresh();
            },
          )
        }
      >
        <p className="mb-4">
          This removes {pet.name}’s profile, photo and weight history and can’t be undone. If you
          just want to hide {pet.name}, archive instead. Type{' '}
          <strong className="text-ink">{pet.name}</strong> to confirm.
        </p>
        <TextField
          label={`Type ${pet.name}`}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          autoComplete="off"
        />
      </ConfirmDialog>
    </div>
  );
}
