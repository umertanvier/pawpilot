'use client';
import {
  BellRing,
  Check,
  Clock,
  Download,
  Pencil,
  Play,
  RotateCcw,
  SkipForward,
  Square,
  Trash2,
  Undo2,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  MED_STATUS_LABEL,
  NOT_LOGGED_EXPLAINER,
  OCCURRENCE_STATUS_LABEL,
  addDays,
  formatDateUS,
  medicationLogSchema,
  refillSchema,
  type AdherenceRowDto,
  type CalendarItemDto,
  type MedicationDto,
  type MedicationLogDto,
  type RefillDto,
} from '@pawpilot/shared';
import { apiFetch } from '@/lib/api-client';
import { dateTimeIn } from '@/lib/format';
import { useNow } from '@/lib/use-now';
import { useSubmit } from '@/lib/use-submit';
import { Alert } from '../ui/alert';
import { Button, ButtonLink, buttonClass } from '../ui/button';
import { Card, CardHeader } from '../ui/card';
import { ConfirmDialog } from '../ui/confirm-dialog';
import { Dialog } from '../ui/dialog';
import { SelectField, TextField } from '../ui/field';
import { TextAreaField } from '../ui/textarea';
import { ProvenanceBadge, StatusPill, useOccurrenceAction } from './bits';

const DELIVERY_WORDS: Record<string, string> = {
  queued: 'Waiting to send',
  sent: 'Sent to phone',
  delivered: 'Delivered to phone',
  failed: 'Couldn’t reach the phone',
  suppressed_quiet_hours: 'Held for quiet hours',
  suppressed_pref: 'Phone alerts off',
  deduplicated: 'Not needed',
};

export function MedicationDetail({
  med,
  doses,
  refills,
  timezone,
  today,
}: {
  med: MedicationDto;
  doses: CalendarItemDto[];
  refills: RefillDto[];
  timezone: string;
  today: string;
}) {
  const router = useRouter();
  const [historyKey, setHistoryKey] = useState(0);
  const refresh = useCallback(() => {
    setHistoryKey((k) => k + 1);
    router.refresh();
  }, [router]);
  const { act, isBusy, error } = useOccurrenceAction(refresh);
  const [stopOpen, setStopOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [refillOpen, setRefillOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const year = Number(today.slice(0, 4));
  const active = med.status === 'active';
  const now = useNow();

  async function setStatus(body: Record<string, unknown>) {
    setBusy(true);
    setActionError(null);
    try {
      await apiFetch(`/medications/${med.id}/status`, { body });
      setStopOpen(false);
      router.refresh();
    } catch (e) {
      setActionError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-4 rounded-xl bg-surface p-5 shadow-card sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-[28px] font-extrabold leading-tight tracking-tight text-ink">
                {med.name}
              </h1>
              {!active && (
                <StatusPill status={med.status === 'completed' ? 'completed' : 'cancelled'} />
              )}
            </div>
            <p className="mt-1 text-[17px] font-semibold text-ink">{med.dosageText}</p>
            <p className="text-[15px] text-muted">{med.frequencyText}</p>
          </div>
          <ProvenanceBadge provenance={med.provenance} />
        </div>
        {!active && (
          <Alert
            tone="info"
            title={`${MED_STATUS_LABEL[med.status]}${med.discontinuedAt ? ` on ${formatDateUS(med.discontinuedAt.slice(0, 10))}` : ''}`}
          >
            {med.discontinuedReason ??
              'No more reminders are sent. The dose history below is kept.'}
          </Alert>
        )}
        <dl className="grid gap-x-6 gap-y-2 text-[15px] sm:grid-cols-2">
          {med.schedule && (
            <div>
              <dt className="text-muted">Schedule</dt>
              <dd className="font-medium">
                {med.schedule.description}
                {!med.schedule.remind && (
                  <span className="block text-sm text-muted">
                    Reminders are off for this schedule.
                  </span>
                )}
              </dd>
            </div>
          )}
          {med.nextDose && active && (
            <div>
              <dt className="text-muted">Next dose</dt>
              <dd className="font-medium">{dateTimeIn(med.nextDose, timezone, year)}</dd>
            </div>
          )}
          {med.instructions && (
            <div className="sm:col-span-2">
              <dt className="text-muted">Instructions</dt>
              <dd className="whitespace-pre-line">{med.instructions}</dd>
            </div>
          )}
          {(med.startDate || med.endDate) && (
            <div>
              <dt className="text-muted">Course</dt>
              <dd>
                {med.startDate ? formatDateUS(med.startDate) : '—'} to{' '}
                {med.endDate ? formatDateUS(med.endDate) : 'ongoing'}
              </dd>
            </div>
          )}
          {med.prescribingVetName && (
            <div>
              <dt className="text-muted">Prescribed by</dt>
              <dd>{med.prescribingVetName}</dd>
            </div>
          )}
          {med.notes && (
            <div className="sm:col-span-2">
              <dt className="text-muted">Notes</dt>
              <dd className="whitespace-pre-line">{med.notes}</dd>
            </div>
          )}
          {med.prescriptionDocumentId && med.prescriptionDocumentId !== med.sourceDocumentId && (
            <div>
              <dt className="text-muted">Prescription</dt>
              <dd>
                <Link
                  href={`/inbox/${med.prescriptionDocumentId}`}
                  className="font-semibold text-primary-strong hover:underline"
                >
                  Open the prescription
                </Link>
              </dd>
            </div>
          )}
          {med.sourceDocumentId && (
            <div>
              <dt className="text-muted">From</dt>
              <dd>
                <Link
                  href={`/inbox/${med.sourceDocumentId}`}
                  className="font-semibold text-primary-strong hover:underline"
                >
                  The document you confirmed
                </Link>
              </dd>
            </div>
          )}
        </dl>
        {actionError && <Alert tone="danger">{actionError}</Alert>}
        {med.canEdit && (
          <div className="flex flex-wrap gap-2">
            <ButtonLink
              href={`/pets/${med.petId}/health/medications/${med.id}/edit`}
              size="sm"
              variant="secondary"
            >
              <Pencil className="size-4" aria-hidden /> Edit
            </ButtonLink>
            {active ? (
              <Button
                size="sm"
                variant="secondary"
                icon={<Square className="size-4" aria-hidden />}
                onClick={() => setStopOpen(true)}
              >
                Stop medication
              </Button>
            ) : (
              <Button
                size="sm"
                variant="secondary"
                loading={busy}
                icon={<Play className="size-4" aria-hidden />}
                onClick={() => setStatus({ status: 'active' })}
              >
                Restart
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              icon={<Trash2 className="size-4" aria-hidden />}
              onClick={() => setDeleteOpen(true)}
            >
              Delete
            </Button>
          </div>
        )}
      </section>

      {med.schedule && (
        <Card aria-label="Doses">
          <CardHeader
            title="Doses"
            description="Yesterday, today and tomorrow. Logging a dose records who gave it and when."
            action={
              med.canLog ? (
                <Button size="sm" variant="secondary" onClick={() => setLogOpen(true)}>
                  Log another dose
                </Button>
              ) : undefined
            }
          />
          {error && <Alert tone="danger">{error}</Alert>}
          {doses.length === 0 ? (
            <p className="text-[15px] text-muted">No scheduled doses in these days.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-line">
              {doses.map((d) => {
                const done = d.status === 'completed' || d.status === 'skipped';
                const due = new Date(d.start).getTime() <= now + 2 * 3600_000;
                return (
                  <li key={d.key} className="flex flex-wrap items-center gap-3 py-3">
                    <span className="w-40 text-[15px] font-semibold tabular">
                      {dateTimeIn(d.start, timezone, year)}
                    </span>
                    <StatusPill status={d.status} />
                    {d.status === 'unanswered' && (
                      <span className="basis-full text-sm text-muted sm:basis-auto">
                        {NOT_LOGGED_EXPLAINER}
                      </span>
                    )}
                    <span className="ml-auto flex flex-wrap gap-2">
                      {d.canComplete && d.reminderId && !done && due && (
                        <>
                          <Button
                            size="sm"
                            loading={isBusy(d.reminderId, d.start, 'complete')}
                            icon={<Check className="size-4" aria-hidden />}
                            onClick={() => act(d.reminderId!, d.start, 'complete')}
                          >
                            Given
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            loading={isBusy(d.reminderId, d.start, 'skip')}
                            icon={<SkipForward className="size-4" aria-hidden />}
                            onClick={() => act(d.reminderId!, d.start, 'skip')}
                          >
                            Skipped
                          </Button>
                          {new Date(d.start).getTime() <= now && (
                            <Button
                              size="sm"
                              variant="ghost"
                              loading={isBusy(d.reminderId, d.start, 'snooze')}
                              icon={<Clock className="size-4" aria-hidden />}
                              onClick={() =>
                                act(d.reminderId!, d.start, 'snooze', { snoozeMinutes: 15 })
                              }
                            >
                              Remind me in 15 min
                            </Button>
                          )}
                        </>
                      )}
                      {d.canComplete && d.reminderId && done && (
                        <Button
                          size="sm"
                          variant="ghost"
                          loading={isBusy(d.reminderId, d.start, 'reopen')}
                          icon={<Undo2 className="size-4" aria-hidden />}
                          onClick={() => act(d.reminderId!, d.start, 'reopen')}
                        >
                          Undo
                        </Button>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      )}
      {!med.schedule && med.canLog && (
        <Card aria-label="Doses">
          <CardHeader
            title="Doses"
            description="This medication has no schedule. You can still log doses."
          />
          <Button
            size="sm"
            variant="secondary"
            className="self-start"
            onClick={() => setLogOpen(true)}
          >
            Log a dose
          </Button>
        </Card>
      )}

      <DoseHistory key={historyKey} med={med} timezone={timezone} today={today} />

      <Card aria-label="Refills">
        <CardHeader
          title="Refills"
          description={
            med.refillDueOn
              ? `Next refill needed by ${formatDateUS(med.refillDueOn)}${med.refillsRemaining !== null ? ` · ${med.refillsRemaining} refill${med.refillsRemaining === 1 ? '' : 's'} left` : ''}.`
              : med.refillsRemaining !== null
                ? `${med.refillsRemaining} refill${med.refillsRemaining === 1 ? '' : 's'} left.`
                : 'Track refills so you get a reminder before running out.'
          }
          action={
            med.canEdit ? (
              <Button
                size="sm"
                variant="secondary"
                icon={<RotateCcw className="size-4" aria-hidden />}
                onClick={() => setRefillOpen(true)}
              >
                Record a refill
              </Button>
            ) : undefined
          }
        />
        {refills.length > 0 ? (
          <ul className="flex flex-col divide-y divide-line">
            {refills.map((r) => (
              <li key={r.id} className="py-2.5 text-[15px]">
                <span className="font-semibold">{formatDateUS(r.refilledOn)}</span>
                {r.quantity && <span className="text-muted"> · {r.quantity}</span>}
                {r.notes && <span className="block text-sm text-muted">{r.notes}</span>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[15px] text-muted">No refills recorded yet.</p>
        )}
      </Card>

      <StopDialog
        open={stopOpen}
        onClose={() => setStopOpen(false)}
        busy={busy}
        onStop={(status, reason) => setStatus({ status, reason })}
        name={med.name}
      />
      <LogDoseDialog
        open={logOpen}
        med={med}
        today={today}
        onClose={() => setLogOpen(false)}
        onSaved={() => {
          setLogOpen(false);
          setHistoryKey((k) => k + 1);
          router.refresh();
        }}
      />
      <RefillDialog
        open={refillOpen}
        med={med}
        today={today}
        onClose={() => setRefillOpen(false)}
        onSaved={() => {
          setRefillOpen(false);
          router.refresh();
        }}
      />
      <ConfirmDialog
        open={deleteOpen}
        title={`Delete ${med.name}?`}
        confirmLabel="Delete medication"
        loading={busy}
        onClose={() => setDeleteOpen(false)}
        onConfirm={async () => {
          setBusy(true);
          try {
            await apiFetch(`/medications/${med.id}`, { method: 'DELETE' });
            router.push(`/pets/${med.petId}/health?tab=medications`);
            router.refresh();
          } catch (e) {
            setActionError((e as Error).message);
            setDeleteOpen(false);
          } finally {
            setBusy(false);
          }
        }}
      >
        This removes the medication, its reminders and its whole dose history for everyone. If{' '}
        {med.petName} simply stopped taking it, use “Stop medication” instead to keep the history.
      </ConfirmDialog>
    </div>
  );
}

function StopDialog({
  open,
  onClose,
  onStop,
  busy,
  name,
}: {
  open: boolean;
  onClose: () => void;
  onStop: (s: 'discontinued' | 'completed', reason: string | null) => void;
  busy: boolean;
  name: string;
}) {
  const [status, setStatus] = useState<'discontinued' | 'completed'>('discontinued');
  const [reason, setReason] = useState('');
  return (
    <Dialog
      open={open}
      title={`Stop ${name}?`}
      description="Reminders stop right away. Everything logged so far is kept."
      onClose={onClose}
    >
      <div className="flex flex-col gap-4">
        <SelectField
          label="Why"
          value={status}
          onChange={(e) => setStatus(e.target.value as 'completed')}
        >
          <option value="discontinued">The vet stopped it / we stopped it</option>
          <option value="completed">The course is finished</option>
        </SelectField>
        <TextAreaField
          label="Note (optional)"
          rows={2}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
        <div className="flex justify-end gap-3">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={busy} onClick={() => onStop(status, reason.trim() || null)}>
            Stop medication
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

function LogDoseDialog({
  open,
  med,
  today,
  onClose,
  onSaved,
}: {
  open: boolean;
  med: MedicationDto;
  today: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { submit, pending, fieldErrors, formError } = useSubmit(medicationLogSchema, (input) =>
    apiFetch(`/medications/${med.id}/logs`, { body: input }),
  );
  const [nowLocal] = useState(() =>
    new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 16),
  );
  return (
    <Dialog
      open={open}
      title="Log a dose"
      description={`${med.name} — ${med.dosageText}`}
      onClose={onClose}
    >
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const when = String(f.get('when'));
          const ok = await submit({
            status: String(f.get('status')),
            administeredAt: when ? new Date(when).toISOString() : null,
            note: String(f.get('note') ?? '') || null,
            skipReason: String(f.get('skipReason') ?? '') || null,
          });
          if (ok) onSaved();
        }}
      >
        {formError && <Alert tone="danger">{formError.message}</Alert>}
        <SelectField label="What happened" name="status" defaultValue="given">
          <option value="given">Given</option>
          <option value="skipped">Skipped</option>
        </SelectField>
        <TextField
          label="When"
          name="when"
          type="datetime-local"
          defaultValue={nowLocal}
          max={`${today}T23:59`}
          error={fieldErrors.administeredAt}
        />
        <TextAreaField label="Note (optional)" name="note" rows={2} error={fieldErrors.note} />
        <TextField
          label="If skipped, why (optional)"
          name="skipReason"
          error={fieldErrors.skipReason}
        />
        <p className="text-sm text-muted">
          To log a scheduled dose, use the Given / Skipped buttons next to it instead.
        </p>
        <div className="flex justify-end">
          <Button type="submit" loading={pending}>
            Save
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function RefillDialog({
  open,
  med,
  today,
  onClose,
  onSaved,
}: {
  open: boolean;
  med: MedicationDto;
  today: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { submit, pending, fieldErrors, formError } = useSubmit(refillSchema, (input) =>
    apiFetch(`/medications/${med.id}/refills`, { body: input }),
  );
  return (
    <Dialog open={open} title="Record a refill" description={med.name} onClose={onClose}>
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const ok = await submit({
            refilledOn: String(f.get('refilledOn')),
            quantity: String(f.get('quantity') ?? '') || null,
            notes: String(f.get('notes') ?? '') || null,
            nextRefillDueOn: String(f.get('nextRefillDueOn') ?? '') || null,
          });
          if (ok) onSaved();
        }}
      >
        {formError && <Alert tone="danger">{formError.message}</Alert>}
        <TextField
          label="Refilled on"
          name="refilledOn"
          type="date"
          defaultValue={today}
          max={today}
          error={fieldErrors.refilledOn}
        />
        <TextField
          label="Quantity"
          name="quantity"
          defaultValue={med.refillQuantity ?? ''}
          error={fieldErrors.quantity}
        />
        <TextField
          label="Next refill needed by (optional)"
          name="nextRefillDueOn"
          type="date"
          min={today}
          error={fieldErrors.nextRefillDueOn}
        />
        <TextAreaField label="Notes (optional)" name="notes" rows={2} error={fieldErrors.notes} />
        {med.refillsRemaining !== null && (
          <p className="text-sm text-muted">
            Refills left will go from {med.refillsRemaining} to{' '}
            {Math.max(0, med.refillsRemaining - 1)}.
          </p>
        )}
        <div className="flex justify-end">
          <Button type="submit" loading={pending}>
            Save refill
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function DoseHistory({
  med,
  timezone,
  today,
}: {
  med: MedicationDto;
  timezone: string;
  today: string;
}) {
  const [from, setFrom] = useState(addDays(today, -13));
  const [to, setTo] = useState(today);
  const [rows, setRows] = useState<AdherenceRowDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [undoing, setUndoing] = useState<string | null>(null);
  const year = Number(today.slice(0, 4));

  const load = useCallback(() => {
    apiFetch<{ data: AdherenceRowDto[] }>(`/medications/${med.id}/adherence?from=${from}&to=${to}`)
      .then((r) => {
        setRows(r.data);
        setError(null);
      })
      .catch((e: Error) => setError(e.message));
  }, [med.id, from, to]);
  useEffect(() => {
    load();
  }, [load]);

  const now = useNow();
  const scheduled = rows?.filter((r) => r.scheduled && new Date(r.at).getTime() <= now) ?? [];
  const given = scheduled.filter((r) => r.log?.status === 'given').length;
  const skipped = scheduled.filter((r) => r.log?.status === 'skipped').length;
  const notLogged = scheduled.filter((r) => !r.log).length;

  async function undo(log: MedicationLogDto) {
    setUndoing(log.id);
    try {
      await apiFetch(`/medication-logs/${log.id}`, { method: 'DELETE' });
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setUndoing(null);
    }
  }

  return (
    <Card aria-label="Dose history">
      <CardHeader
        title="Dose history"
        description="What the reminders did, and what people logged — kept separate. “Not logged” means nobody recorded it."
        action={
          <a
            href={`/api/v1/medications/${med.id}/adherence?from=${from}&to=${to}&format=csv`}
            className={buttonClass('secondary', 'sm')}
          >
            <Download className="size-4" aria-hidden /> Export CSV
          </a>
        }
      />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <TextField
          label="From"
          type="date"
          value={from}
          max={to}
          onChange={(e) => e.target.value && setFrom(e.target.value)}
        />
        <TextField
          label="To"
          type="date"
          value={to}
          min={from}
          max={today}
          onChange={(e) => e.target.value && setTo(e.target.value)}
        />
      </div>
      {error && <Alert tone="danger">{error}</Alert>}
      {rows === null && !error && <p className="text-muted">Loading…</p>}
      {rows && (
        <>
          {scheduled.length > 0 && (
            <p className="mb-3 text-[15px]">
              <strong>{given}</strong> given · <strong>{skipped}</strong> skipped ·{' '}
              <strong>{notLogged}</strong> not logged, out of {scheduled.length} scheduled.
            </p>
          )}
          {rows.length === 0 ? (
            <p className="text-[15px] text-muted">Nothing in these dates.</p>
          ) : (
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-[15px]">
                <thead>
                  <tr className="border-b border-line text-sm text-muted">
                    <th className="py-2 pr-3 font-semibold">Scheduled</th>
                    <th className="py-2 pr-3 font-semibold">Reminder</th>
                    <th className="py-2 pr-3 font-semibold">Logged</th>
                    <th className="py-2 pr-3 font-semibold">By</th>
                    <th className="py-2 font-semibold">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((r) => (
                    <tr key={`${r.at}:${r.log?.id ?? ''}`}>
                      <td className="py-2.5 pr-3 tabular">
                        {r.scheduled ? dateTimeIn(r.at, timezone, year) : 'Extra dose'}
                      </td>
                      <td className="py-2.5 pr-3">
                        {r.reminder ? (
                          <span className="flex flex-col">
                            <span className="inline-flex items-center gap-1">
                              <BellRing className="size-3.5 text-muted" aria-hidden />{' '}
                              {r.reminder === 'unanswered'
                                ? 'No one logged it'
                                : OCCURRENCE_STATUS_LABEL[r.reminder]}
                            </span>
                            {r.delivery && (
                              <span className="text-sm text-muted">
                                {DELIVERY_WORDS[r.delivery] ?? r.delivery}
                              </span>
                            )}
                          </span>
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3">
                        {r.log ? (
                          <span className="flex flex-col">
                            <span className="font-semibold">
                              {r.log.status === 'given' ? 'Given' : 'Skipped'}
                            </span>
                            <span className="text-sm text-muted">
                              {dateTimeIn(r.log.administeredAt, timezone, year)}
                            </span>
                            {(r.log.note || r.log.skipReason) && (
                              <span className="text-sm text-muted">
                                {[r.log.note, r.log.skipReason].filter(Boolean).join(' — ')}
                              </span>
                            )}
                          </span>
                        ) : new Date(r.at).getTime() > now ? (
                          <span className="text-muted">Upcoming</span>
                        ) : (
                          <StatusPill status="unanswered" />
                        )}
                      </td>
                      <td className="py-2.5 pr-3 text-muted">{r.log?.loggedBy ?? '—'}</td>
                      <td className="py-2.5 text-right">
                        {r.log && med.canLog && (
                          <Button
                            size="sm"
                            variant="ghost"
                            loading={undoing === r.log.id}
                            onClick={() => undo(r.log!)}
                          >
                            Undo
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </Card>
  );
}
