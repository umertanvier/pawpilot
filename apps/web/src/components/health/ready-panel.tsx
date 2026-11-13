'use client';
import { FileCheck2, Inbox } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { HEALTH_RECORD_TYPE_LABEL, RECORD_TABLE_TYPES, formatDateUS } from '@pawpilot/shared';
import { ApiClientError, apiFetch } from '@/lib/api-client';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { EmptyState } from '../ui/empty-state';
import { SelectField, TextField } from '../ui/field';
import { TextAreaField } from '../ui/textarea';

export interface ReadyItem {
  id: string;
  kind: 'medication' | 'vaccination' | 'treatment' | 'follow_up' | 'lab_result' | 'condition';
  petId: string;
  petName: string;
  documentId: string | null;
  documentTitle: string | null;
  documentDate: string | null;
  suggestion: Record<string, string | number | null>;
}

const KIND: Record<ReadyItem['kind'], { label: string; button: string }> = {
  medication: { label: 'Medication', button: 'Add to Medications' },
  vaccination: { label: 'Vaccination', button: 'Add to Vaccinations' },
  treatment: { label: 'Treatment', button: 'Add to timeline' },
  follow_up: { label: 'Follow-up instructions', button: 'Add to timeline' },
  lab_result: { label: 'Lab result', button: 'Add to timeline' },
  condition: { label: 'Condition', button: 'Add to timeline' },
};

/** Details confirmed from documents, waiting to become real records. Everything is editable first. */
type Added = { item: ReadyItem; table: string; id: string };

const ADDED_TO: Record<string, string> = {
  medications: 'Medications',
  vaccinations: 'Vaccinations',
  health_records: 'the health timeline',
};

export function ReadyPanel({ items, today }: { items: ReadyItem[]; today: string }) {
  const [added, setAdded] = useState<Added[]>([]);
  return (
    <div className="flex flex-col gap-4">
      {added.map((a) => (
        <Alert key={a.id} tone="success" title={`Added to ${ADDED_TO[a.table] ?? 'its section'}.`}>
          {a.table === 'medications' ? (
            <Link
              href={`/pets/${a.item.petId}/health/medications/${a.id}`}
              className="font-semibold underline"
            >
              Open the medication to set up a dose schedule
            </Link>
          ) : a.table === 'vaccinations' ? (
            <Link
              href={`/pets/${a.item.petId}/health?tab=vaccinations`}
              className="font-semibold underline"
            >
              See vaccinations
            </Link>
          ) : (
            <Link
              href={`/pets/${a.item.petId}/health?tab=timeline`}
              className="font-semibold underline"
            >
              See the timeline
            </Link>
          )}
        </Alert>
      ))}
      {items.length === 0 ? (
        <EmptyState icon={<Inbox className="size-5" aria-hidden />} title="Nothing waiting">
          When you confirm a medication, vaccination or other health detail from a document in the
          Care Inbox, it shows up here so you can add it with one tap.
        </EmptyState>
      ) : (
        <>
          <p className="max-w-[65ch] text-[15px] text-muted">
            You confirmed these from documents. Check them, change anything you need, then add them
            — they’ll be labeled “From a document you confirmed”.
          </p>
          <ul className="flex flex-col gap-4">
            {items.map((i) => (
              <ReadyCard
                key={i.id}
                item={i}
                today={today}
                onAdded={(r) => setAdded((list) => [{ item: i, ...r }, ...list])}
              />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function ReadyCard({
  item,
  today,
  onAdded,
}: {
  item: ReadyItem;
  today: string;
  onAdded: (r: { table: string; id: string }) => void;
}) {
  const router = useRouter();
  const s = item.suggestion;
  const [busy, setBusy] = useState<'add' | 'dismiss' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const val = (k: string) => (s[k] === null || s[k] === undefined ? '' : String(s[k]));

  async function add(form: HTMLFormElement) {
    const f = new FormData(form);
    const fields: Record<string, unknown> = {};
    for (const [k, v] of f.entries()) {
      const t = String(v).trim();
      fields[k] = t === '' ? null : k === 'refillsRemaining' ? Number(t) : t;
    }
    setBusy('add');
    setError(null);
    setFieldErrors({});
    try {
      const r = await apiFetch<{ table: string; id: string }>(`/ready-to-add/${item.id}`, {
        body: { fields },
      });
      onAdded(r);
      router.refresh();
    } catch (e) {
      if (e instanceof ApiClientError) {
        setFieldErrors(e.fields);
        setError(Object.keys(e.fields).length ? 'Please fix the highlighted fields.' : e.message);
      } else setError('Something went wrong. Please try again.');
    } finally {
      setBusy(null);
    }
  }

  async function dismiss() {
    setBusy('dismiss');
    try {
      await apiFetch(`/ready-to-add/${item.id}`, { method: 'DELETE' });
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <li className="rounded-xl bg-surface p-4 shadow-card sm:p-5">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-sky px-2.5 py-0.5 text-xs font-bold text-ink">
          {KIND[item.kind].label}
        </span>
        {item.documentId && (
          <Link
            href={`/inbox/${item.documentId}`}
            className="inline-flex items-center gap-1 text-sm font-semibold text-primary-strong hover:underline"
          >
            <FileCheck2 className="size-4" aria-hidden />
            {item.documentTitle ?? 'Document'}
            {item.documentDate ? ` · ${formatDateUS(item.documentDate)}` : ''}
          </Link>
        )}
      </div>
      <form
        noValidate
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void add(e.currentTarget);
        }}
      >
        {error && <Alert tone="danger">{error}</Alert>}
        {item.kind === 'medication' && (
          <>
            <TextField
              label="Name and strength"
              name="name"
              defaultValue={val('name')}
              error={fieldErrors.name}
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField
                label="Dose — as written"
                name="dosageText"
                defaultValue={val('dosageText')}
                error={fieldErrors.dosageText}
              />
              <TextField
                label="How often — as written"
                name="frequencyText"
                defaultValue={val('frequencyText')}
                error={fieldErrors.frequencyText}
              />
            </div>
            <TextField
              label="Instructions"
              name="instructions"
              defaultValue={val('instructions')}
              error={fieldErrors.instructions}
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField
                label="Start date"
                name="startDate"
                type="date"
                defaultValue={val('startDate')}
                error={fieldErrors.startDate}
              />
              <TextField
                label="End date"
                name="endDate"
                type="date"
                defaultValue={val('endDate')}
                error={fieldErrors.endDate}
              />
              <TextField
                label="Quantity per fill"
                name="refillQuantity"
                defaultValue={val('refillQuantity')}
                error={fieldErrors.refillQuantity}
              />
              <TextField
                label="Refills left"
                name="refillsRemaining"
                type="number"
                min={0}
                max={99}
                defaultValue={val('refillsRemaining')}
                error={fieldErrors.refillsRemaining}
              />
            </div>
          </>
        )}
        {item.kind === 'vaccination' && (
          <>
            <TextField
              label="Vaccine"
              name="vaccineName"
              defaultValue={val('vaccineName')}
              error={fieldErrors.vaccineName}
            />
            <div className="grid gap-3 sm:grid-cols-3">
              <TextField
                label="Date given"
                name="administeredOn"
                type="date"
                max={today}
                defaultValue={val('administeredOn')}
                error={fieldErrors.administeredOn}
              />
              <TextField
                label="Next due (from the document)"
                name="nextDueOn"
                type="date"
                defaultValue={val('nextDueOn')}
                error={fieldErrors.nextDueOn}
              />
              <TextField
                label="Lot number"
                name="lotNumber"
                defaultValue={val('lotNumber')}
                error={fieldErrors.lotNumber}
              />
            </div>
            <p className="text-sm text-muted">
              If you change the due date, it’s saved as a date you entered.
            </p>
          </>
        )}
        {item.kind !== 'medication' && item.kind !== 'vaccination' && (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <SelectField
                label="Type"
                name="recordType"
                defaultValue={val('recordType') || 'other'}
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
                defaultValue={val('occurredOn') || today}
                error={fieldErrors.occurredOn}
              />
            </div>
            <TextField
              label="Title"
              name="title"
              defaultValue={val('title')}
              error={fieldErrors.title}
            />
            <TextAreaField
              label="Details"
              name="description"
              rows={3}
              defaultValue={val('description')}
              error={fieldErrors.description}
            />
          </>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="ghost" loading={busy === 'dismiss'} onClick={dismiss}>
            Don’t add
          </Button>
          <Button type="submit" loading={busy === 'add'}>
            {KIND[item.kind].button}
          </Button>
        </div>
      </form>
    </li>
  );
}
