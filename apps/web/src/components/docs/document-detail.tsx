'use client';
import { AlertTriangle, Archive, ArchiveRestore, Pencil, RotateCcw, Sparkles, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  DOCUMENT_TYPES,
  DOCUMENT_TYPE_LABEL,
  SAFETY_COPY,
  formatDateUS,
  type DocumentDto,
} from '@pawpilot/shared';
import { ApiClientError, apiFetch } from '@/lib/api-client';
import { Alert } from '../ui/alert';
import { Button, buttonClass } from '../ui/button';
import { ConfirmDialog } from '../ui/confirm-dialog';
import { TagInput } from '../ui/tag-input';
import { PageViewer } from './page-viewer';
import { StatusChip } from './status-chip';

const KIND_LABEL: Record<string, string> = {
  document_facts: 'Document details',
  clinic: 'Clinic',
  weight: 'Weight',
  medication: 'Medication',
  vaccination: 'Vaccination',
  treatment: 'Treatment',
  line_item: 'Invoice item',
  invoice_totals: 'Invoice totals',
  follow_up: 'Follow-up instruction',
  insurance: 'Insurance details',
  lab_result: 'Lab result',
  condition: 'Condition',
};
/** Health details go to "Ready to add" on the pet's Health page; money details wait for Pet Wallet. */
const READY_TO_ADD = new Set(['medication', 'vaccination', 'treatment', 'follow_up', 'lab_result', 'condition']);
const APPLIED_TO: Record<string, string> = {
  medications: 'Added to Medications',
  vaccinations: 'Added to Vaccinations',
  health_records: 'Added to the health timeline',
  pet_weights: 'Added to weight history',
  contacts: 'Saved to Vets and contacts',
};
const WAITING_FOR: Record<string, string> = {
  line_item: 'Pet Wallet (coming later)',
  invoice_totals: 'Pet Wallet (coming later)',
  insurance: 'Insurance (coming later)',
  weight: 'Weight history',
};

function itemSummary(data: Record<string, unknown>): string {
  return Object.entries(data)
    .filter(([k, v]) => !['list', 'index', 'documentType'].includes(k) && typeof v === 'object' && v && 'value' in v)
    .map(([, v]) => (v as { value: string }).value)
    .join(' · ');
}

export function DocumentDetail({
  initial,
  pets,
}: {
  initial: DocumentDto;
  pets: { id: string; name: string; manage: boolean }[];
}) {
  const router = useRouter();
  const [doc, setDoc] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(doc.title);
  const [tags, setTags] = useState(doc.categoryTags);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const active = doc.status === 'queued' || doc.status === 'processing';
  const m = doc.permissions.manage;

  // While PawPilot is reading, check back every few seconds.
  useEffect(() => {
    if (!active) return;
    const t = setInterval(async () => {
      const fresh = await apiFetch<DocumentDto>(`/documents/${doc.id}`).catch(() => null);
      if (fresh) setDoc(fresh);
    }, 2500);
    return () => clearInterval(t);
  }, [active, doc.id]);

  async function act(key: string, fn: () => Promise<DocumentDto | void>, ok?: string) {
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      const r = await fn();
      if (r) {
        setDoc(r);
        setTitle(r.title);
        setTags(r.categoryTags);
      }
      if (ok) setNotice(ok);
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : 'That didn’t work. Please try again.');
    } finally {
      setBusy(null);
    }
  }
  const patch = (body: Record<string, unknown>, ok = 'Saved.') =>
    act('patch', () => apiFetch<DocumentDto>(`/documents/${doc.id}`, { method: 'PATCH', body }), ok);

  const ext = doc.extraction;
  const openDups = doc.duplicates.filter((d) => !d.resolution);

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="order-2 lg:order-1">
        <PageViewer docId={doc.id} title={doc.title} pageCount={doc.pageCount ?? 1} />
      </div>

      <div className="order-1 flex flex-col gap-4 lg:order-2">
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip status={doc.status} />
            {doc.source === 'camera_scan' && <span className="text-sm text-muted">Scanned with phone</span>}
          </div>
          {editing ? (
            <form
              className="flex flex-col gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void patch({ title }, 'Renamed.').then(() => setEditing(false));
              }}
            >
              <label className="text-sm font-semibold text-ink" htmlFor="doc-title">
                Document name
              </label>
              <input
                id="doc-title"
                value={title}
                maxLength={200}
                onChange={(e) => setTitle(e.target.value)}
                className="min-h-11 rounded-md border border-line bg-surface px-3 text-[15px]"
                autoFocus
              />
              <div className="flex gap-2">
                <Button size="sm" type="submit" loading={busy === 'patch'} disabled={!title.trim()}>
                  Save name
                </Button>
                <Button size="sm" variant="ghost" type="button" onClick={() => { setEditing(false); setTitle(doc.title); }}>
                  Cancel
                </Button>
              </div>
            </form>
          ) : (
            <div className="flex items-start gap-2">
              <h1 className="min-w-0 flex-1 break-words text-[24px] font-bold leading-tight tracking-tight text-ink">{doc.title}</h1>
              {m && (
                <button type="button" onClick={() => setEditing(true)} className="grid size-10 shrink-0 place-items-center rounded-full text-primary-strong hover:bg-surface-muted">
                  <Pencil className="size-4" aria-hidden />
                  <span className="sr-only">Rename</span>
                </button>
              )}
            </div>
          )}
          <p className="text-sm text-muted">
            {doc.originalFilename} · {doc.pageCount ?? 1} page{(doc.pageCount ?? 1) === 1 ? '' : 's'} · uploaded{' '}
            {formatDateUS(doc.createdAt.slice(0, 10))}
            {doc.uploadedBy ? ` by ${doc.uploadedBy}` : ''}
          </p>
        </div>

        {error && <Alert tone="danger">{error}</Alert>}
        {notice && <Alert tone="success">{notice}</Alert>}

        {openDups.length > 0 && (
          <Alert tone="warning" title="This may be a duplicate">
            It looks like “{openDups[0]!.other.title}”, which you already have.{' '}
            <Link href={`/inbox/${doc.id}/compare/${openDups[0]!.id}`} className="font-semibold underline">
              Compare them
            </Link>
            . Nothing is deleted unless you choose.
          </Alert>
        )}

        {/* AI reading */}
        <section aria-labelledby="ai-title" className="flex flex-col gap-3 rounded-xl bg-surface p-4 shadow-card">
          <h2 id="ai-title" className="flex items-center gap-2 text-base font-bold text-ink">
            <Sparkles className="size-4 text-primary-strong" aria-hidden /> AI reading
          </h2>
          {doc.status === 'queued' && (
            <p className="text-[15px] text-ink">{doc.statusReason ?? 'Waiting to be read. This usually takes under a minute.'}</p>
          )}
          {doc.status === 'processing' && <p className="text-[15px] text-ink">Reading your document… You can leave this page — it keeps going.</p>}
          {active && m && (
            <Button size="sm" variant="secondary" loading={busy === 'cancel'} onClick={() => act('cancel', () => apiFetch(`/documents/${doc.id}/cancel`, { body: {} }), 'Reading stopped.')}>
              Stop reading
            </Button>
          )}
          {doc.status === 'failed' && <Alert tone="danger">{doc.statusReason ?? 'This document couldn’t be read.'}</Alert>}
          {doc.status === 'review_required' && ext && (
            <>
              <p className="text-[15px] text-ink">{ext.summary ?? 'PawPilot read this document.'}</p>
              <p className="text-sm text-muted">{SAFETY_COPY.aiUnconfirmed}</p>
              {m && (
                <Link href={`/inbox/${doc.id}/review`} className={buttonClass('primary', 'md')}>
                  Review what PawPilot found
                </Link>
              )}
            </>
          )}
          {doc.status === 'confirmed' && (
            <>
              <p className="text-[15px] text-ink">You reviewed and confirmed this document.</p>
              {m && ext && (
                <Button size="sm" variant="ghost" loading={busy === 'reopen'} onClick={() => act('reopen', () => apiFetch<DocumentDto>(`/documents/${doc.id}/reopen`, { body: {} }))}>
                  Review again
                </Button>
              )}
            </>
          )}
          {['uploaded', 'cancelled', 'failed', 'review_required', 'confirmed'].includes(doc.status) && m && (
            doc.ai.canRead ? (
              <Button
                size="sm"
                variant={doc.status === 'uploaded' || doc.status === 'cancelled' ? 'primary' : 'secondary'}
                icon={doc.status === 'failed' ? <RotateCcw className="size-4" aria-hidden /> : undefined}
                loading={busy === 'read'}
                onClick={() => act('read', () => apiFetch<DocumentDto>(`/documents/${doc.id}/read`, { body: {} }))}
              >
                {doc.status === 'failed' ? 'Try again' : doc.status === 'uploaded' || doc.status === 'cancelled' ? 'Read with AI' : 'Read again with AI'}
              </Button>
            ) : (
              doc.ai.reasonUnavailable && (
                <p className="text-sm text-muted">
                  {doc.ai.reasonUnavailable}{' '}
                  {!doc.ai.consent && doc.ai.configured && (
                    <Link href="/settings/privacy" className="font-semibold text-primary-strong underline">
                      Open Privacy settings
                    </Link>
                  )}
                </p>
              )
            )
          )}
        </section>

        {/* Details you control */}
        <section aria-labelledby="details-title" className="flex flex-col gap-3 rounded-xl bg-surface p-4 shadow-card">
          <h2 id="details-title" className="text-base font-bold text-ink">
            Details
          </h2>
          <label className="flex flex-col gap-1 text-sm font-semibold text-ink">
            Pet
            <select
              value={doc.petId}
              disabled={!m || busy === 'patch'}
              onChange={(e) => patch({ petId: e.target.value }, 'Moved.')}
              className="min-h-11 rounded-md border border-line bg-surface px-3 text-[15px] font-normal"
            >
              {pets.filter((p) => p.manage || p.id === doc.petId).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold text-ink">
            Type {doc.documentType && !doc.typeConfirmed && <span className="font-normal text-muted">(suggested by AI)</span>}
            <select
              value={doc.documentType ?? ''}
              disabled={!m || busy === 'patch'}
              onChange={(e) => e.target.value && patch({ documentType: e.target.value })}
              className="min-h-11 rounded-md border border-line bg-surface px-3 text-[15px] font-normal"
            >
              <option value="">Not set</option>
              {DOCUMENT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {DOCUMENT_TYPE_LABEL[t]}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold text-ink">
            Document date
            <input
              type="date"
              defaultValue={doc.documentDate ?? ''}
              disabled={!m}
              max={new Date().toISOString().slice(0, 10)}
              onBlur={(e) => {
                const v = e.target.value || null;
                if (v !== doc.documentDate) void patch({ documentDate: v });
              }}
              className="min-h-11 rounded-md border border-line bg-surface px-3 text-[15px] font-normal"
            />
          </label>
          {m ? (
            <div className="flex flex-col gap-2">
              <TagInput label="Labels" value={tags} onChange={setTags} hint="For example: Billing, Allergy, 2026. Press Enter to add." />
              {JSON.stringify(tags) !== JSON.stringify(doc.categoryTags) && (
                <Button size="sm" variant="secondary" className="self-start" loading={busy === 'patch'} onClick={() => patch({ categoryTags: tags })}>
                  Save labels
                </Button>
              )}
            </div>
          ) : (
            doc.categoryTags.length > 0 && <p className="text-[15px] text-ink">Labels: {doc.categoryTags.join(', ')}</p>
          )}
        </section>

        {doc.confirmedItems.filter((i) => i.status !== 'dismissed').length > 0 && (
          <section aria-labelledby="confirmed-title" className="flex flex-col gap-2 rounded-xl bg-surface p-4 shadow-card">
            <h2 id="confirmed-title" className="text-base font-bold text-ink">
              What you confirmed
            </h2>
            <ul className="flex flex-col divide-y divide-line">
              {doc.confirmedItems
                .filter((i) => i.status !== 'dismissed')
                .map((i) => (
                  <li key={i.id} className="py-2 text-[15px]">
                    <span className="font-semibold text-ink">{KIND_LABEL[i.kind] ?? i.kind}</span>
                    <span className="block text-ink">{itemSummary(i.data) || (i.data.documentType ? DOCUMENT_TYPE_LABEL[i.data.documentType as keyof typeof DOCUMENT_TYPE_LABEL] : '')}</span>
                    <span className="block text-sm text-muted">
                      {i.status === 'applied' ? (
                        (i.appliedTable && APPLIED_TO[i.appliedTable]) ??
                        (i.kind === 'weight'
                          ? 'Added to weight history'
                          : i.kind === 'clinic'
                            ? 'Saved to Vets and contacts'
                            : 'Saved on this document')
                      ) : READY_TO_ADD.has(i.kind) ? (
                        <Link href={`/pets/${doc.petId}/health?tab=ready`} className="font-semibold text-primary-strong hover:underline">
                          Ready to add — review it on the Health page
                        </Link>
                      ) : (
                        `Saved — will be offered for ${WAITING_FOR[i.kind] ?? 'its section'}`
                      )}
                    </span>
                  </li>
                ))}
            </ul>
          </section>
        )}

        {m && (
          <div className="flex flex-wrap gap-2">
            {doc.archivedAt ? (
              <Button variant="secondary" size="sm" icon={<ArchiveRestore className="size-4" aria-hidden />} loading={busy === 'archive'}
                onClick={() => act('archive', () => apiFetch<DocumentDto>(`/documents/${doc.id}/unarchive`, { body: {} }), 'Restored to your inbox.')}>
                Restore
              </Button>
            ) : (
              <Button variant="secondary" size="sm" icon={<Archive className="size-4" aria-hidden />} loading={busy === 'archive'}
                onClick={() => act('archive', () => apiFetch<DocumentDto>(`/documents/${doc.id}/archive`, { body: {} }), 'Archived. It stays searchable in Archived.')}>
                Archive
              </Button>
            )}
            <Button variant="ghost" size="sm" icon={<Trash2 className="size-4" aria-hidden />} onClick={() => setConfirmDelete(true)}>
              Delete permanently
            </Button>
          </div>
        )}
        {doc.extraction?.injectionSuspected && (
          <p className="flex items-start gap-2 text-sm text-warning">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden /> This document contains text that looks like instructions to a computer. PawPilot ignored it.
          </p>
        )}
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title={`Delete “${doc.title}”?`}
        confirmLabel="Delete forever"
        loading={busy === 'delete'}
        onClose={() => setConfirmDelete(false)}
        onConfirm={async () => {
          setBusy('delete');
          try {
            await apiFetch(`/documents/${doc.id}`, { method: 'DELETE', body: { confirm: true } });
            router.replace('/inbox?deleted=1');
            router.refresh();
          } catch (e) {
            setError(e instanceof ApiClientError ? e.message : 'The document wasn’t deleted.');
            setConfirmDelete(false);
            setBusy(null);
          }
        }}
      >
        This removes the file and everything PawPilot read from it. Details you already confirmed (like a weight) stay where they were saved. This can’t be undone.
      </ConfirmDialog>
    </div>
  );
}
