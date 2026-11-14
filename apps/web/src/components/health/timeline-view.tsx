'use client';
import { Download, History, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  HEALTH_RECORD_TYPES,
  HEALTH_RECORD_TYPE_LABEL,
  PROVENANCES,
  PROVENANCE_LABEL,
  RECORD_TABLE_TYPES,
  healthRecordCreateSchema,
  type ContactDto,
  type HealthRecordDto,
  type TimelineEntryDto,
} from '@pawpilot/shared';
import { apiFetch } from '@/lib/api-client';
import { monthTitle, shortDate } from '@/lib/format';
import { useSubmit } from '@/lib/use-submit';
import { Alert } from '../ui/alert';
import { Button, buttonClass } from '../ui/button';
import { ConfirmDialog } from '../ui/confirm-dialog';
import { Dialog } from '../ui/dialog';
import { EmptyState } from '../ui/empty-state';
import { SelectField, TextField } from '../ui/field';
import { TextAreaField } from '../ui/textarea';
import { DocumentSelect, ProvenanceBadge, type DocOption } from './bits';

type Revision = {
  id: string;
  changedAt: string;
  changedBy: string | null;
  changes: Record<string, { from: unknown; to: unknown }>;
};

const FIELD_LABEL: Record<string, string> = {
  record_type: 'Type',
  occurred_on: 'Date',
  title: 'Title',
  description: 'Details',
  notes: 'Notes',
  provider_contact_id: 'Vet or provider',
};

function linkFor(e: TimelineEntryDto, petId: string): string | null {
  switch (e.source) {
    case 'medication':
      return `/pets/${petId}/health/medications/${e.id}`;
    case 'vaccination':
      return `/pets/${petId}/health?tab=vaccinations`;
    case 'weight':
      return `/pets/${petId}`;
    case 'appointment':
      return `/calendar?date=${e.date}`;
    default:
      return null;
  }
}

export function TimelineView({
  petId,
  petName,
  entries,
  canEdit,
  today,
  contacts,
  documents,
  filters,
}: {
  petId: string;
  petName: string;
  entries: TimelineEntryDto[];
  canEdit: boolean;
  today: string;
  contacts: ContactDto[];
  documents: DocOption[];
  filters: { type?: string; src?: string; q?: string; from?: string; to?: string };
}) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [q, setQ] = useState(filters.q ?? '');
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  function setFilter(patch: Record<string, string | undefined>) {
    const next = new URLSearchParams(sp.toString());
    next.set('tab', 'timeline');
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  }

  const exportQs = new URLSearchParams({ petId });
  if (filters.type) exportQs.set('types', filters.type);
  if (filters.src) exportQs.set('provenance', filters.src);
  if (filters.q) exportQs.set('q', filters.q);
  if (filters.from) exportQs.set('from', filters.from);
  if (filters.to) exportQs.set('to', filters.to);
  const filtered = Boolean(filters.type || filters.src || filters.q || filters.from || filters.to);

  const groups: { month: string; items: TimelineEntryDto[] }[] = [];
  for (const e of entries) {
    const m = e.date.slice(0, 7);
    if (groups.at(-1)?.month !== m) groups.push({ month: m, items: [] });
    groups.at(-1)!.items.push(e);
  }
  const year = Number(today.slice(0, 4));

  return (
    <div className="flex flex-col gap-5">
      <form
        role="search"
        className="grid gap-3 rounded-xl bg-surface p-4 shadow-card sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr]"
        onSubmit={(e) => {
          e.preventDefault();
          setFilter({ q: q.trim() || undefined });
        }}
      >
        <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-1">
          <div className="flex-1">
            <TextField
              label="Search"
              name="q"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="e.g. limping, rabies, ALT"
            />
          </div>
          <Button
            type="submit"
            variant="secondary"
            className="mb-0.5"
            icon={<Search className="size-4" aria-hidden />}
          >
            Search
          </Button>
        </div>
        <SelectField
          label="Type"
          value={filters.type ?? ''}
          onChange={(e) => setFilter({ type: e.target.value || undefined })}
        >
          <option value="">All types</option>
          {HEALTH_RECORD_TYPES.map((t) => (
            <option key={t} value={t}>
              {HEALTH_RECORD_TYPE_LABEL[t]}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Source"
          value={filters.src ?? ''}
          onChange={(e) => setFilter({ src: e.target.value || undefined })}
        >
          <option value="">Any source</option>
          {PROVENANCES.filter((p) => p !== 'ai_unconfirmed').map((p) => (
            <option key={p} value={p}>
              {PROVENANCE_LABEL[p]}
            </option>
          ))}
        </SelectField>
        <TextField
          label="From"
          type="date"
          value={filters.from ?? ''}
          max={today}
          onChange={(e) => setFilter({ from: e.target.value || undefined })}
        />
        <TextField
          label="To"
          type="date"
          value={filters.to ?? ''}
          max={today}
          onChange={(e) => setFilter({ to: e.target.value || undefined })}
        />
        <div className="flex flex-wrap items-end gap-2">
          {filtered && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setQ('');
                setFilter({
                  type: undefined,
                  src: undefined,
                  q: undefined,
                  from: undefined,
                  to: undefined,
                });
              }}
            >
              Clear filters
            </Button>
          )}
        </div>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[15px] text-muted">
          {entries.length} {entries.length === 1 ? 'entry' : 'entries'}
          {filtered ? (entries.length === 1 ? ' matches your filters' : ' match your filters') : ''}
        </p>
        <div className="flex flex-wrap gap-2">
          <a
            href={`/api/v1/timeline?${exportQs}&format=pdf`}
            className={buttonClass('secondary', 'sm')}
          >
            <Download className="size-4" aria-hidden /> PDF
          </a>
          <a
            href={`/api/v1/timeline?${exportQs}&format=csv`}
            className={buttonClass('secondary', 'sm')}
          >
            <Download className="size-4" aria-hidden /> Spreadsheet (CSV)
          </a>
          {canEdit && (
            <Button
              size="sm"
              icon={<Plus className="size-4" aria-hidden />}
              onClick={() => setAdding(true)}
            >
              Add record
            </Button>
          )}
        </div>
      </div>

      {entries.length === 0 ? (
        <EmptyState
          title={filtered ? 'Nothing matches these filters' : `${petName}’s timeline is empty`}
        >
          {filtered
            ? 'Try a different word or clear the filters.'
            : 'Vet visits, vaccinations, medications, weights and confirmed document details will appear here, newest first.'}
        </EmptyState>
      ) : (
        <ol className="flex flex-col gap-6">
          {groups.map((g) => (
            <li key={g.month}>
              <h3 className="mb-2 text-sm font-bold text-muted">{monthTitle(`${g.month}-01`)}</h3>
              <ol className="flex flex-col divide-y divide-line rounded-xl bg-surface shadow-card">
                {g.items.map((e) => {
                  const href = linkFor(e, petId);
                  const body = (
                    <>
                      <span className="w-24 shrink-0 text-sm text-muted tabular">
                        {shortDate(e.date, year)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs font-bold text-primary-strong">
                          {HEALTH_RECORD_TYPE_LABEL[e.recordType]}
                        </span>
                        <span className="block font-semibold text-ink">{e.title}</span>
                        {e.detail && (
                          <span className="block whitespace-pre-line text-[15px] text-muted">
                            {e.detail}
                          </span>
                        )}
                        <span className="mt-1.5 flex flex-wrap items-center gap-2">
                          <ProvenanceBadge provenance={e.provenance} />
                          {e.sourceDocumentId && (
                            <Link
                              href={`/inbox/${e.sourceDocumentId}`}
                              className="text-xs font-semibold text-primary-strong hover:underline"
                            >
                              View document
                            </Link>
                          )}
                        </span>
                      </span>
                    </>
                  );
                  return (
                    <li key={e.key}>
                      {e.source === 'record' ? (
                        <button
                          type="button"
                          onClick={() => setOpen(e.id)}
                          className="flex w-full items-start gap-3 p-4 text-left hover:bg-surface-muted/50"
                        >
                          {body}
                        </button>
                      ) : href ? (
                        <Link
                          href={href}
                          className="flex items-start gap-3 p-4 hover:bg-surface-muted/50"
                        >
                          {body}
                        </Link>
                      ) : (
                        <div className="flex items-start gap-3 p-4">{body}</div>
                      )}
                    </li>
                  );
                })}
              </ol>
            </li>
          ))}
        </ol>
      )}
      {entries.length >= 500 && (
        <p className="text-sm text-muted">
          Showing the newest 500. Narrow the dates to see older entries.
        </p>
      )}

      <Dialog
        open={adding}
        title="Add a health record"
        description={`For ${petName}. Saved as “${PROVENANCE_LABEL.owner_entered}”.`}
        onClose={() => setAdding(false)}
      >
        <RecordForm
          petId={petId}
          today={today}
          contacts={contacts}
          documents={documents}
          onSaved={() => {
            setAdding(false);
            router.refresh();
          }}
        />
      </Dialog>
      {open && (
        <RecordDialog
          id={open}
          petId={petId}
          today={today}
          contacts={contacts}
          documents={documents}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}

function RecordForm({
  petId,
  today,
  record,
  contacts,
  documents,
  onSaved,
}: {
  petId: string;
  today: string;
  record?: HealthRecordDto;
  contacts: ContactDto[];
  documents: DocOption[];
  onSaved: () => void;
}) {
  const { submit, pending, fieldErrors, formError } = useSubmit(
    healthRecordCreateSchema,
    (input) =>
      record
        ? apiFetch(`/health-records/${record.id}`, {
            method: 'PATCH',
            body: { ...input, petId: undefined },
          })
        : apiFetch('/health-records', { body: input }),
  );
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const ok = await submit({
          petId,
          recordType: String(f.get('recordType')),
          occurredOn: String(f.get('occurredOn')),
          title: String(f.get('title') ?? ''),
          description: String(f.get('description') ?? '') || null,
          notes: String(f.get('notes') ?? '') || null,
          providerContactId: String(f.get('providerContactId') ?? '') || null,
          sourceDocumentId: String(f.get('sourceDocumentId') ?? '') || null,
        });
        if (ok) onSaved();
      }}
    >
      {formError && <Alert tone="danger">{formError.message}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          label="Type"
          name="recordType"
          defaultValue={record?.recordType ?? 'vet_visit'}
          error={fieldErrors.recordType}
        >
          {RECORD_TABLE_TYPES.map((t) => (
            <option key={t} value={t}>
              {HEALTH_RECORD_TYPE_LABEL[t]}
            </option>
          ))}
        </SelectField>
        <TextField
          label="Date"
          name="occurredOn"
          type="date"
          max={today}
          defaultValue={record?.occurredOn ?? today}
          error={fieldErrors.occurredOn}
        />
      </div>
      <TextField
        label="Title"
        name="title"
        defaultValue={record?.title}
        placeholder="e.g. Ear infection follow-up"
        error={fieldErrors.title}
      />
      <TextAreaField
        label="Details (optional)"
        name="description"
        rows={4}
        defaultValue={record?.description ?? ''}
        error={fieldErrors.description}
      />
      <TextAreaField
        label="Private notes (optional)"
        name="notes"
        rows={2}
        defaultValue={record?.notes ?? ''}
        error={fieldErrors.notes}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        {contacts.length > 0 && (
          <SelectField
            label="Vet or provider (optional)"
            name="providerContactId"
            defaultValue={record?.providerContactId ?? ''}
          >
            <option value="">Not chosen</option>
            {contacts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </SelectField>
        )}
        <DocumentSelect
          label="Related document (optional)"
          name="sourceDocumentId"
          documents={documents}
          defaultValue={record?.sourceDocumentId}
        />
      </div>
      <div className="flex justify-end">
        <Button type="submit" loading={pending}>
          {record ? 'Save changes' : 'Add record'}
        </Button>
      </div>
    </form>
  );
}

function RecordDialog({
  id,
  petId,
  today,
  contacts,
  documents,
  onClose,
}: {
  id: string;
  petId: string;
  today: string;
  contacts: ContactDto[];
  documents: DocOption[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [record, setRecord] = useState<(HealthRecordDto & { canEdit: boolean }) | null>(null);
  const [revs, setRevs] = useState<Revision[] | null>(null);
  const [mode, setMode] = useState<'view' | 'edit'>('view');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<HealthRecordDto & { canEdit: boolean }>(`/health-records/${id}`)
      .then(setRecord)
      .catch((e: Error) => setError(e.message));
  }, [id]);

  return (
    <Dialog open title={record ? record.title : 'Health record'} onClose={onClose} wide>
      {error && <Alert tone="danger">{error}</Alert>}
      {!record && !error && <p className="text-muted">Loading…</p>}
      {record && mode === 'edit' && (
        <RecordForm
          petId={petId}
          today={today}
          record={record}
          contacts={contacts}
          documents={documents}
          onSaved={() => {
            onClose();
            router.refresh();
          }}
        />
      )}
      {record && mode === 'view' && (
        <div className="flex flex-col gap-4">
          <dl className="grid grid-cols-[120px_1fr] gap-x-3 gap-y-2 text-[15px]">
            <dt className="text-muted">Type</dt>
            <dd className="font-medium">{HEALTH_RECORD_TYPE_LABEL[record.recordType]}</dd>
            <dt className="text-muted">Date</dt>
            <dd className="font-medium">{shortDate(record.occurredOn)}</dd>
            {record.description && (
              <>
                <dt className="text-muted">Details</dt>
                <dd className="whitespace-pre-line">{record.description}</dd>
              </>
            )}
            {record.notes && (
              <>
                <dt className="text-muted">Notes</dt>
                <dd className="whitespace-pre-line">{record.notes}</dd>
              </>
            )}
            {record.providerName && (
              <>
                <dt className="text-muted">Vet or provider</dt>
                <dd>{record.providerName}</dd>
              </>
            )}
            {record.sourceDocumentId && (
              <>
                <dt className="text-muted">Document</dt>
                <dd>
                  <Link
                    href={`/inbox/${record.sourceDocumentId}`}
                    className="font-semibold text-primary-strong hover:underline"
                  >
                    Open the document
                  </Link>
                </dd>
              </>
            )}
            <dt className="text-muted">Source</dt>
            <dd>
              <ProvenanceBadge provenance={record.provenance} />
            </dd>
            <dt className="text-muted">Added</dt>
            <dd>
              {new Date(record.createdAt).toLocaleDateString('en-US', { dateStyle: 'medium' })}
              {record.createdBy ? ` by ${record.createdBy}` : ''}
            </dd>
            {record.updatedAt !== record.createdAt && (
              <>
                <dt className="text-muted">Last updated</dt>
                <dd>
                  {new Date(record.updatedAt).toLocaleDateString('en-US', { dateStyle: 'medium' })}
                  {record.updatedBy ? ` by ${record.updatedBy}` : ''}
                </dd>
              </>
            )}
          </dl>
          <div className="flex flex-wrap gap-2">
            {record.canEdit && (
              <>
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<Pencil className="size-4" aria-hidden />}
                  onClick={() => setMode('edit')}
                >
                  Edit
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<Trash2 className="size-4" aria-hidden />}
                  onClick={() => setConfirm(true)}
                >
                  Delete
                </Button>
              </>
            )}
            {record.revisions > 0 && revs === null && (
              <Button
                size="sm"
                variant="ghost"
                icon={<History className="size-4" aria-hidden />}
                onClick={() =>
                  apiFetch<{ data: Revision[] }>(`/health-records/${id}/revisions`)
                    .then((r) => setRevs(r.data))
                    .catch((e: Error) => setError(e.message))
                }
              >
                Edit history ({record.revisions})
              </Button>
            )}
          </div>
          {revs && (
            <section aria-label="Edit history" className="rounded-lg bg-surface-muted p-4">
              <h3 className="mb-2 text-sm font-bold">Edit history</h3>
              <ol className="flex flex-col gap-3">
                {revs.map((r) => (
                  <li key={r.id} className="text-sm">
                    <p className="font-semibold text-ink">
                      {new Date(r.changedAt).toLocaleString('en-US', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                      {r.changedBy ? ` · ${r.changedBy}` : ''}
                    </p>
                    <ul className="mt-1 flex flex-col gap-0.5 text-muted">
                      {Object.entries(r.changes).map(([k, v]) => (
                        <li key={k}>
                          {FIELD_LABEL[k] ?? k}:{' '}
                          <span className="line-through">{String(v.from ?? '—')}</span> →{' '}
                          <span className="text-ink">{String(v.to ?? '—')}</span>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>
      )}
      <ConfirmDialog
        open={confirm}
        title="Delete this record?"
        confirmLabel="Delete record"
        loading={busy}
        onClose={() => setConfirm(false)}
        onConfirm={async () => {
          setBusy(true);
          try {
            await apiFetch(`/health-records/${id}`, { method: 'DELETE' });
            onClose();
            router.refresh();
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
            setConfirm(false);
          }
        }}
      >
        It will be removed from the timeline for everyone in your household. This can’t be undone.
      </ConfirmDialog>
    </Dialog>
  );
}
