'use client';
import { Check, Pause, Pencil, Play, Plus, ShieldCheck, SkipForward, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  CARE_TYPES,
  CARE_TYPE_LABEL,
  OCCURRENCE_STATUS_LABEL,
  formatDateUS,
  formatTimeOfDay,
  parseRRule,
  preventiveCreateSchema,
  zonedTimeToUtc,
  type PreventiveDto,
} from '@pawpilot/shared';
import { apiFetch } from '@/lib/api-client';
import { useSubmit } from '@/lib/use-submit';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { ConfirmDialog } from '../ui/confirm-dialog';
import { Dialog } from '../ui/dialog';
import { EmptyState } from '../ui/empty-state';
import { SelectField, TextField } from '../ui/field';
import { TextAreaField } from '../ui/textarea';
import {
  DocumentSelect,
  LeadPicker,
  RecurrencePicker,
  StatusPill,
  useOccurrenceAction,
  type DocOption,
  type RecurrenceValue,
} from './bits';

export function PreventivePanel({
  petId,
  petName,
  items,
  canEdit,
  canComplete,
  timezone,
  today,
  documents,
}: {
  petId: string;
  petName: string;
  items: PreventiveDto[];
  canEdit: boolean;
  canComplete: boolean;
  timezone: string;
  today: string;
  documents: DocOption[];
}) {
  const router = useRouter();
  const { act, isBusy, error } = useOccurrenceAction(() => router.refresh());
  const [editing, setEditing] = useState<PreventiveDto | 'new' | null>(null);
  const [deleting, setDeleting] = useState<PreventiveDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function setActive(c: PreventiveDto, active: boolean) {
    try {
      await apiFetch(`/preventive-care/${c.id}`, { method: 'PATCH', body: { active } });
      router.refresh();
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-[60ch] text-[15px] text-muted">
          Flea, tick and heartworm prevention, grooming, dental care and checkups — on the schedule
          you choose.
        </p>
        {canEdit && (
          <Button
            size="sm"
            icon={<Plus className="size-4" aria-hidden />}
            onClick={() => setEditing('new')}
          >
            Add preventive care
          </Button>
        )}
      </div>
      {(error || err) && <Alert tone="danger">{error ?? err}</Alert>}
      {items.length === 0 ? (
        <EmptyState
          icon={<ShieldCheck className="size-5" aria-hidden />}
          title={`No preventive care set up for ${petName}`}
        >
          Add a monthly heartworm chew, a flea treatment, or a grooming appointment so everyone
          knows when it’s due.
        </EmptyState>
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((c) => {
            const at =
              c.nextDueOn && c.reminderId
                ? zonedTimeToUtc(c.nextDueOn, c.time, timezone).toISOString()
                : null;
            return (
              <li key={c.id} className="flex flex-col gap-3 rounded-xl bg-surface p-4 shadow-card">
                <div className="flex flex-wrap items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-primary-strong">
                      {CARE_TYPE_LABEL[c.careType]}
                    </p>
                    <p className="font-semibold text-ink">
                      {c.title}
                      {c.productName ? (
                        <span className="font-normal text-muted"> · {c.productName}</span>
                      ) : null}
                    </p>
                    <p className="text-[15px] text-muted">
                      {c.recurrenceText} at {formatTimeOfDay(c.time)}
                      {c.lastCompletedOn ? ` · Last done ${formatDateUS(c.lastCompletedOn)}` : ''}
                    </p>
                    {c.active ? (
                      c.nextDueOn && (
                        <p className="mt-1 text-[15px]">
                          Next due <strong>{formatDateUS(c.nextDueOn)}</strong>
                        </p>
                      )
                    ) : (
                      <p className="mt-1 text-[15px] text-muted">Paused — no reminders.</p>
                    )}
                  </div>
                  {c.active && c.nextDueOn && <StatusPill status={c.dueStatus} />}
                </div>
                <div className="flex flex-wrap gap-2">
                  {canComplete && c.active && at && c.nextDueOn && c.nextDueOn <= today && (
                    <>
                      <Button
                        size="sm"
                        loading={isBusy(c.reminderId!, at, 'complete')}
                        icon={<Check className="size-4" aria-hidden />}
                        onClick={() => act(c.reminderId!, at, 'complete')}
                      >
                        Mark done
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        loading={isBusy(c.reminderId!, at, 'skip')}
                        icon={<SkipForward className="size-4" aria-hidden />}
                        onClick={() => act(c.reminderId!, at, 'skip')}
                      >
                        Skip this time
                      </Button>
                    </>
                  )}
                  {c.canEdit && (
                    <>
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={<Pencil className="size-4" aria-hidden />}
                        onClick={() => setEditing(c)}
                      >
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={
                          c.active ? (
                            <Pause className="size-4" aria-hidden />
                          ) : (
                            <Play className="size-4" aria-hidden />
                          )
                        }
                        onClick={() => setActive(c, !c.active)}
                      >
                        {c.active ? 'Pause' : 'Resume'}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={<Trash2 className="size-4" aria-hidden />}
                        onClick={() => setDeleting(c)}
                      >
                        Delete
                      </Button>
                    </>
                  )}
                </div>
                {c.attachmentDocumentId && (
                  <a
                    href={`/inbox/${c.attachmentDocumentId}`}
                    className="text-sm font-semibold text-primary-strong hover:underline"
                  >
                    View attachment
                  </a>
                )}
                {c.history.some((h) => h.status === 'completed' || h.status === 'skipped') && (
                  <details className="text-sm">
                    <summary className="cursor-pointer font-semibold text-primary-strong">
                      History
                    </summary>
                    <ul className="mt-2 flex flex-col gap-1 text-muted">
                      {c.history
                        .filter((h) => h.status === 'completed' || h.status === 'skipped')
                        .slice(0, 12)
                        .map((h) => (
                          <li key={h.occurrenceId}>
                            {formatDateUS(h.scheduledFor.slice(0, 10))} —{' '}
                            {OCCURRENCE_STATUS_LABEL[h.status]}
                          </li>
                        ))}
                    </ul>
                  </details>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <Dialog
        open={editing !== null}
        title={editing === 'new' ? 'Add preventive care' : 'Edit preventive care'}
        onClose={() => setEditing(null)}
      >
        {editing !== null && (
          <PreventiveForm
            petId={petId}
            today={today}
            documents={documents}
            item={editing === 'new' ? undefined : editing}
            onSaved={() => {
              setEditing(null);
              router.refresh();
            }}
          />
        )}
      </Dialog>
      <ConfirmDialog
        open={deleting !== null}
        title={`Delete ${deleting?.title ?? 'this item'}?`}
        confirmLabel="Delete"
        loading={busy}
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          setBusy(true);
          try {
            await apiFetch(`/preventive-care/${deleting!.id}`, { method: 'DELETE' });
            router.refresh();
          } catch (e) {
            setErr((e as Error).message);
          } finally {
            setBusy(false);
            setDeleting(null);
          }
        }}
      >
        Its reminders and history are removed. To stop reminders but keep the history, pause it
        instead.
      </ConfirmDialog>
    </div>
  );
}

function PreventiveForm({
  petId,
  today,
  item,
  documents,
  onSaved,
}: {
  petId: string;
  today: string;
  item?: PreventiveDto;
  documents: DocOption[];
  onSaved: () => void;
}) {
  const rule = item ? parseRRule(item.rrule) : null;
  const [careType, setCareType] = useState<string>(item?.careType ?? 'heartworm');
  const [title, setTitle] = useState(item?.title ?? CARE_TYPE_LABEL.heartworm);
  const [recurrence, setRecurrence] = useState<RecurrenceValue>(
    item
      ? rule
        ? {
            freq: rule.freq,
            interval: rule.interval,
            byWeekday: rule.byWeekday,
            until: rule.until ?? null,
          }
        : null
      : { freq: 'monthly', interval: 1 },
  );
  const [due, setDue] = useState(item?.nextDueOn ?? today);
  const [lead, setLead] = useState<number[]>(item?.leadMinutes ?? [0]);
  const { submit, pending, fieldErrors, formError } = useSubmit(preventiveCreateSchema, (input) => {
    if (item) {
      const { petId: _p, ...patch } = input;
      void _p;
      return apiFetch(`/preventive-care/${item.id}`, { method: 'PATCH', body: patch });
    }
    return apiFetch('/preventive-care', { body: input });
  });
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const ok = await submit({
          petId,
          careType,
          title,
          productName: String(f.get('productName') ?? '').trim() || null,
          recurrence,
          nextDueOn: due,
          time: String(f.get('time') ?? '09:00'),
          leadMinutes: lead,
          notes: String(f.get('notes') ?? '').trim() || null,
          attachmentDocumentId: documents.length
            ? String(f.get('attachmentDocumentId') ?? '') || null
            : (item?.attachmentDocumentId ?? null),
          active: item?.active ?? true,
        });
        if (ok) onSaved();
      }}
    >
      {formError && <Alert tone="danger">{formError.message}</Alert>}
      <SelectField
        label="Type"
        value={careType}
        onChange={(e) => {
          const t = e.target.value as keyof typeof CARE_TYPE_LABEL;
          if (!title || Object.values(CARE_TYPE_LABEL).includes(title))
            setTitle(t === 'custom' ? '' : CARE_TYPE_LABEL[t]);
          setCareType(t);
        }}
      >
        {CARE_TYPES.map((t) => (
          <option key={t} value={t}>
            {CARE_TYPE_LABEL[t]}
          </option>
        ))}
      </SelectField>
      <TextField
        label="Name"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        error={fieldErrors.title}
      />
      <TextField
        label="Product (optional)"
        name="productName"
        defaultValue={item?.productName ?? ''}
        placeholder="e.g. the brand on the box"
        error={fieldErrors.productName}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label={item ? 'Next due on' : 'First due on'}
          type="date"
          value={due}
          onChange={(e) => setDue(e.target.value)}
          error={fieldErrors.nextDueOn}
        />
        <TextField
          label="Time"
          name="time"
          type="time"
          defaultValue={item?.time ?? '09:00'}
          error={fieldErrors.time}
        />
      </div>
      <RecurrencePicker
        value={recurrence}
        onChange={setRecurrence}
        startDate={due}
        noneLabel="One time only"
        error={fieldErrors.recurrence}
      />
      <LeadPicker value={lead} onChange={setLead} choices={[0, 60, 1440, 3 * 1440, 7 * 1440]} />
      <TextAreaField
        label="Notes (optional)"
        name="notes"
        rows={2}
        defaultValue={item?.notes ?? ''}
        error={fieldErrors.notes}
      />
      <DocumentSelect
        label="Attachment (optional)"
        name="attachmentDocumentId"
        documents={documents}
        defaultValue={item?.attachmentDocumentId}
      />
      <div className="flex justify-end">
        <Button type="submit" loading={pending}>
          {item ? 'Save changes' : 'Add'}
        </Button>
      </div>
    </form>
  );
}
