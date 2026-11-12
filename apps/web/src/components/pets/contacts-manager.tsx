'use client';
import { Pencil, Phone, Plus, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { CONTACT_KIND_LABEL, type ContactDto } from '@pawpilot/shared';
import { apiFetch, ApiClientError } from '@/lib/api-client';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { ConfirmDialog } from '../ui/confirm-dialog';
import { EmptyState } from '../ui/empty-state';
import { ContactDialog } from './contact-dialog';

export function ContactsManager({
  contacts,
  canEdit,
}: {
  contacts: ContactDto[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<ContactDto | null | 'new'>(null);
  const [deleting, setDeleting] = useState<ContactDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-5">
      {error && <Alert tone="danger">{error}</Alert>}
      {canEdit && (
        <div>
          <Button icon={<Plus className="size-4" aria-hidden />} onClick={() => setEditing('new')}>
            Add contact
          </Button>
        </div>
      )}
      {contacts.length === 0 ? (
        <EmptyState title="No contacts yet">
          Add your vet clinic, an emergency vet and anyone a sitter should call.
        </EmptyState>
      ) : (
        <ul className="overflow-hidden rounded-xl bg-surface shadow-card">
          {contacts.map((c) => (
            <li
              key={c.id}
              className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-4 last:border-0"
            >
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-ink">{c.name}</p>
                <p className="text-sm text-muted">
                  {CONTACT_KIND_LABEL[c.kind]}
                  {c.organization ? ` · ${c.organization}` : ''}
                </p>
                {c.phone && (
                  <a
                    href={`tel:${c.phone.replace(/[^\d+]/g, '')}`}
                    className="mt-1 inline-flex items-center gap-1.5 text-[15px] font-semibold text-primary-strong hover:underline"
                  >
                    <Phone className="size-4" aria-hidden /> {c.phone}
                  </a>
                )}
              </div>
              {canEdit && (
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => setEditing(c)}
                    className="grid size-11 place-items-center rounded-md hover:bg-surface-muted"
                    aria-label={`Edit ${c.name}`}
                  >
                    <Pencil className="size-4" aria-hidden />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleting(c)}
                    className="grid size-11 place-items-center rounded-md hover:bg-surface-muted"
                    aria-label={`Delete ${c.name}`}
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <ContactDialog
        open={editing !== null}
        contact={editing === 'new' ? null : editing}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          router.refresh();
        }}
      />
      <ConfirmDialog
        open={deleting !== null}
        title={`Delete ${deleting?.name ?? 'contact'}?`}
        confirmLabel="Delete"
        loading={busy}
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return;
          setBusy(true);
          try {
            await apiFetch(`/contacts/${deleting.id}`, { method: 'DELETE' });
            router.refresh();
          } catch (e) {
            setError(e instanceof ApiClientError ? e.message : 'Please try again.');
          } finally {
            setBusy(false);
            setDeleting(null);
          }
        }}
      >
        Any pet using this contact as its vet will show “Not set” instead.
      </ConfirmDialog>
    </div>
  );
}
