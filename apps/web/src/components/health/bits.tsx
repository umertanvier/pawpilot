'use client';
import { FileCheck2, Plus, Trash2, UserRound } from 'lucide-react';
import { useState } from 'react';
import {
  OCCURRENCE_STATUS_LABEL,
  PROVENANCE_LABEL,
  describeLead,
  describeRecurrence,
  type OccurrenceStatus,
  type Provenance,
  type RecurrenceInput,
} from '@pawpilot/shared';
import { apiFetch } from '@/lib/api-client';
import { weekdayShort } from '@/lib/format';
import { SelectField } from '../ui/field';

/** Where a piece of health information came from — shown on every item. */
export function ProvenanceBadge({ provenance }: { provenance: Provenance }) {
  const fromDoc = provenance === 'document_confirmed';
  const Icon = fromDoc ? FileCheck2 : UserRound;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${
        fromDoc
          ? 'bg-sky text-ink'
          : provenance === 'ai_unconfirmed'
            ? 'bg-warning-bg text-warning'
            : 'bg-surface-muted text-muted'
      }`}
    >
      <Icon className="size-3.5" aria-hidden />
      {PROVENANCE_LABEL[provenance]}
    </span>
  );
}

const STATUS_TONE: Record<string, string> = {
  completed: 'bg-success-bg text-success',
  skipped: 'bg-surface-muted text-muted',
  unanswered: 'bg-warning-bg text-warning',
  overdue: 'bg-danger-bg text-danger',
  due_soon: 'bg-warning-bg text-warning',
  notified: 'bg-info-bg text-info',
  cancelled: 'bg-surface-muted text-muted line-through',
  missed: 'bg-surface-muted text-muted',
  scheduled: 'bg-surface-muted text-ink',
  upcoming: 'bg-surface-muted text-ink',
};
const EXTRA_LABEL: Record<string, string> = {
  overdue: 'Overdue',
  due_soon: 'Due soon',
  upcoming: 'Upcoming',
  missed: 'Missed appointment',
  none: 'No due date',
};

export function StatusPill({ status }: { status: string }) {
  const label =
    OCCURRENCE_STATUS_LABEL[status as OccurrenceStatus] ?? EXTRA_LABEL[status] ?? status;
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-bold ${STATUS_TONE[status] ?? 'bg-surface-muted text-ink'}`}
    >
      {label}
    </span>
  );
}

// ── Recurrence (always chosen by the owner — never guessed) ────────────────
export type RecurrenceValue = {
  freq: 'daily' | 'weekly' | 'monthly' | 'yearly';
  interval: number;
  byWeekday?: number[];
  until?: string | null;
} | null;

const UNIT: Record<string, [string, string]> = {
  daily: ['day', 'days'],
  weekly: ['week', 'weeks'],
  monthly: ['month', 'months'],
  yearly: ['year', 'years'],
};

export function RecurrencePicker({
  value,
  onChange,
  startDate,
  allowNone = true,
  noneLabel = 'Does not repeat',
  error,
}: {
  value: RecurrenceValue;
  onChange: (v: RecurrenceValue) => void;
  startDate: string;
  allowNone?: boolean;
  noneLabel?: string;
  error?: string;
}) {
  const freq = value?.freq ?? 'none';
  return (
    <fieldset className="flex flex-col gap-3 rounded-lg border border-line p-3.5">
      <legend className="px-1 text-sm font-semibold text-ink">Repeats</legend>
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="How often"
          className="min-h-11 rounded-md border border-line bg-surface px-3 text-[15px]"
          value={freq}
          onChange={(e) => {
            const f = e.target.value;
            if (f === 'none') onChange(null);
            else
              onChange({
                freq: f as 'daily',
                interval: value?.interval ?? 1,
                byWeekday: f === 'weekly' ? value?.byWeekday : undefined,
                until: value?.until ?? null,
              });
          }}
        >
          {allowNone && <option value="none">{noneLabel}</option>}
          <option value="daily">Every day / every few days</option>
          <option value="weekly">Every week / every few weeks</option>
          <option value="monthly">Every month / every few months</option>
          <option value="yearly">Every year</option>
        </select>
        {value && (
          <label className="flex items-center gap-2 text-[15px]">
            every
            <input
              type="number"
              min={1}
              max={365}
              aria-label="Interval"
              className="min-h-11 w-20 rounded-md border border-line bg-surface px-3 text-[15px] tabular"
              value={value.interval}
              onChange={(e) =>
                onChange({ ...value, interval: Math.max(1, Number(e.target.value) || 1) })
              }
            />
            {UNIT[value.freq]![value.interval === 1 ? 0 : 1]}
          </label>
        )}
      </div>
      {value?.freq === 'weekly' && (
        <div role="group" aria-label="On these days" className="flex flex-wrap gap-1.5">
          {[0, 1, 2, 3, 4, 5, 6].map((d) => {
            const on = value.byWeekday?.includes(d) ?? false;
            return (
              <button
                key={d}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  const set = new Set(value.byWeekday ?? []);
                  if (on) set.delete(d);
                  else set.add(d);
                  onChange({ ...value, byWeekday: [...set].sort() });
                }}
                className={`min-h-10 min-w-12 rounded-full px-3 text-sm font-semibold ${on ? 'bg-primary text-on-primary' : 'border border-line bg-surface text-ink'}`}
              >
                {weekdayShort(d)}
              </button>
            );
          })}
        </div>
      )}
      {value && (
        <label className="flex flex-wrap items-center gap-2 text-[15px] text-ink">
          Ends
          <input
            type="date"
            aria-label="End date (optional)"
            className="min-h-11 rounded-md border border-line bg-surface px-3 text-[15px]"
            value={value.until ?? ''}
            min={startDate}
            onChange={(e) => onChange({ ...value, until: e.target.value || null })}
          />
          <span className="text-sm text-muted">(leave empty to keep going)</span>
        </label>
      )}
      {value && (
        <p className="text-sm text-muted">
          {describeRecurrence(value as RecurrenceInput as never, startDate)}
        </p>
      )}
      {error && (
        <p className="text-sm font-medium text-danger" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  );
}

// ── "Remind me" choices ─────────────────────────────────────────────────────
const LEAD_CHOICES = [0, 15, 60, 120, 1440, 2 * 1440, 7 * 1440, 14 * 1440];

export function LeadPicker({
  value,
  onChange,
  choices = LEAD_CHOICES,
  label = 'Remind me',
}: {
  value: number[];
  onChange: (v: number[]) => void;
  choices?: number[];
  label?: string;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-semibold text-ink">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {choices.map((m) => {
          const on = value.includes(m);
          return (
            <button
              key={m}
              type="button"
              aria-pressed={on}
              onClick={() => {
                const next = on
                  ? value.filter((x) => x !== m)
                  : [...value, m].sort((a, b) => b - a).slice(0, 4);
                onChange(next);
              }}
              className={`min-h-10 rounded-full px-3.5 text-sm font-semibold ${on ? 'bg-primary text-on-primary' : 'border border-line bg-surface text-ink'}`}
            >
              {describeLead(m)}
            </button>
          );
        })}
      </div>
      <p className="text-sm text-muted">
        {value.length
          ? `Up to 4. ${value.length} chosen.`
          : 'No reminder — it will still show on the calendar.'}
      </p>
    </fieldset>
  );
}

// ── Times of day ────────────────────────────────────────────────────────────
export function TimesEditor({
  value,
  onChange,
  error,
}: {
  value: string[];
  onChange: (v: string[]) => void;
  error?: string;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-semibold text-ink">Times of day</legend>
      <ul className="flex flex-wrap gap-2">
        {value.map((t, i) => (
          <li key={i} className="flex items-center gap-1">
            <input
              type="time"
              aria-label={`Time ${i + 1}`}
              value={t}
              onChange={(e) => onChange(value.map((x, j) => (j === i ? e.target.value : x)))}
              className="min-h-11 rounded-md border border-line bg-surface px-3 text-[15px] tabular"
            />
            {value.length > 1 && (
              <button
                type="button"
                onClick={() => onChange(value.filter((_, j) => j !== i))}
                className="grid size-10 place-items-center rounded-md hover:bg-surface-muted"
              >
                <Trash2 className="size-4" aria-hidden />
                <span className="sr-only">Remove time {i + 1}</span>
              </button>
            )}
          </li>
        ))}
        {value.length < 8 && (
          <li>
            <button
              type="button"
              onClick={() => onChange([...value, value.length ? '20:00' : '08:00'])}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-dashed border-line px-3.5 text-sm font-semibold text-primary-strong hover:bg-surface-muted"
            >
              <Plus className="size-4" aria-hidden /> Add a time
            </button>
          </li>
        )}
      </ul>
      {error && (
        <p className="text-sm font-medium text-danger" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  );
}

// ── Acting on a reminder moment ─────────────────────────────────────────────
export type OccurrenceAction = 'complete' | 'skip' | 'snooze' | 'reopen';

export function useOccurrenceAction(onDone?: () => void) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function act(
    reminderId: string,
    scheduledFor: string,
    action: OccurrenceAction,
    extra: { snoozeMinutes?: number; note?: string | null } = {},
  ) {
    setBusy(`${reminderId}:${scheduledFor}:${action}`);
    setError(null);
    try {
      await apiFetch('/occurrences/act', { body: { reminderId, scheduledFor, action, ...extra } });
      onDone?.();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(null);
    }
  }
  const isBusy = (reminderId: string, scheduledFor: string, action?: OccurrenceAction) =>
    busy !== null &&
    busy.startsWith(`${reminderId}:${scheduledFor}:`) &&
    (!action || busy.endsWith(`:${action}`));
  return { act, isBusy, error, setError };
}

export type DocOption = { id: string; title: string; date: string | null };

/** Optional link to one of the pet's documents (prescription, certificate, receipt…). */
export function DocumentSelect({
  label,
  name,
  documents,
  defaultValue,
}: {
  label: string;
  name: string;
  documents: DocOption[];
  defaultValue?: string | null;
}) {
  if (!documents.length) return null;
  return (
    <SelectField label={label} name={name} defaultValue={defaultValue ?? ''}>
      <option value="">None</option>
      {documents.map((d) => (
        <option key={d.id} value={d.id}>
          {d.title}
          {d.date ? ` (${d.date})` : ''}
        </option>
      ))}
    </SelectField>
  );
}
