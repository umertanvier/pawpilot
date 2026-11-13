'use client';
import { useState } from 'react';
import {
  APPOINTMENT_KINDS,
  APPOINTMENT_KIND_LABEL,
  EVENT_TYPES,
  EVENT_TYPE_LABEL,
  appointmentCreateSchema,
  calendarEventCreateSchema,
  parseRRule,
  type AppointmentDto,
  type CalendarEventDto,
  type ContactDto,
  type EditScope,
} from '@pawpilot/shared';
import { apiFetch } from '@/lib/api-client';
import { useSubmit } from '@/lib/use-submit';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { CheckboxField, SelectField, TextField } from '../ui/field';
import { TextAreaField } from '../ui/textarea';
import { LeadPicker, RecurrencePicker, type RecurrenceValue } from '../health/bits';

export type PetOption = { id: string; name: string; canEdit: boolean };

/** "Only this one / this and following / all" — asked whenever a repeating event changes. */
export function ScopeChooser({
  value,
  onChange,
  verb = 'Change',
}: {
  value: EditScope;
  onChange: (s: EditScope) => void;
  verb?: string;
}) {
  const opts: { v: EditScope; label: string }[] = [
    { v: 'this', label: `${verb} only this one` },
    { v: 'following', label: `${verb} this and all after it` },
    { v: 'all', label: `${verb} every one in the series` },
  ];
  return (
    <fieldset className="flex flex-col gap-2 rounded-lg bg-surface-muted p-3.5">
      <legend className="px-1 text-sm font-semibold text-ink">This event repeats</legend>
      {opts.map((o) => (
        <label key={o.v} className="flex min-h-10 items-center gap-3 text-[15px]">
          <input
            type="radio"
            name="scope"
            value={o.v}
            checked={value === o.v}
            onChange={() => onChange(o.v)}
            className="size-5 accent-[var(--pp-primary)]"
          />
          {o.label}
        </label>
      ))}
    </fieldset>
  );
}

export function EventForm({
  pets,
  canHousehold,
  today,
  event,
  occurrence,
  defaultDate,
  onSaved,
}: {
  pets: PetOption[];
  canHousehold: boolean;
  today: string;
  event?: CalendarEventDto;
  /** For repeating events: the original start (ISO) of the occurrence being edited, and its local date. */
  occurrence?: { start: string; date: string };
  defaultDate?: string;
  onSaved: () => void;
}) {
  const rule = event ? parseRRule(event.rrule) : null;
  const [allDay, setAllDay] = useState(event ? event.time === null : false);
  const [date, setDate] = useState(occurrence?.date ?? event?.date ?? defaultDate ?? today);
  const [recurrence, setRecurrence] = useState<RecurrenceValue>(
    rule
      ? {
          freq: rule.freq,
          interval: rule.interval,
          byWeekday: rule.byWeekday,
          until: rule.until ?? null,
        }
      : null,
  );
  const [lead, setLead] = useState<number[]>(event?.leadMinutes ?? [0]);
  const [scope, setScope] = useState<EditScope>(event?.rrule ? 'this' : 'all');
  const editablePets = pets.filter((p) => p.canEdit);
  const { submit, pending, fieldErrors, formError } = useSubmit(
    calendarEventCreateSchema,
    (input) => {
      if (!event) return apiFetch<CalendarEventDto>('/calendar/events', { body: input });
      const body: Record<string, unknown> = {
        ...input,
        scope: event.rrule ? scope : 'all',
        occurrence: event.rrule ? occurrence?.start : undefined,
      };
      // "Only this one" never changes how the series repeats.
      if (event.rrule && scope === 'this') delete body.recurrence;
      return apiFetch<CalendarEventDto>(`/calendar/events/${event.id}`, { method: 'PATCH', body });
    },
  );

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const petId = String(f.get('petId') ?? '');
        const ok = await submit({
          petId: petId || null,
          eventType: String(f.get('eventType') ?? 'custom'),
          title: String(f.get('title') ?? ''),
          description: String(f.get('description') ?? '').trim() || null,
          date,
          time: allDay ? null : String(f.get('time') ?? '09:00'),
          durationMinutes: allDay ? null : Number(f.get('durationMinutes') ?? 0) || null,
          recurrence,
          leadMinutes: lead,
        });
        if (ok) onSaved();
      }}
    >
      {formError && <Alert tone="danger">{formError.message}</Alert>}
      <TextField
        label="What"
        name="title"
        defaultValue={event?.title}
        placeholder="e.g. Brush teeth"
        error={fieldErrors.title}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          label="For"
          name="petId"
          defaultValue={event ? (event.petId ?? '') : (editablePets[0]?.id ?? '')}
          error={fieldErrors.petId}
        >
          {canHousehold && <option value="">The whole household</option>}
          {editablePets.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </SelectField>
        <SelectField label="Kind" name="eventType" defaultValue={event?.eventType ?? 'custom'}>
          {EVENT_TYPES.map((t) => (
            <option key={t} value={t}>
              {EVENT_TYPE_LABEL[t]}
            </option>
          ))}
        </SelectField>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField
          label="Date"
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          error={fieldErrors.date}
        />
        {!allDay && (
          <TextField
            label="Time"
            name="time"
            type="time"
            defaultValue={event?.time ?? '09:00'}
            error={fieldErrors.time}
          />
        )}
        {!allDay && (
          <SelectField
            label="Length"
            name="durationMinutes"
            defaultValue={String(event?.durationMinutes ?? '')}
          >
            <option value="">Not set</option>
            <option value="15">15 minutes</option>
            <option value="30">30 minutes</option>
            <option value="60">1 hour</option>
            <option value="120">2 hours</option>
          </SelectField>
        )}
      </div>
      <CheckboxField
        label="All day"
        checked={allDay}
        onChange={(e) => setAllDay(e.target.checked)}
      />
      {(!event?.rrule || scope !== 'this') && (
        <RecurrencePicker
          value={recurrence}
          onChange={setRecurrence}
          startDate={date}
          error={fieldErrors.recurrence}
        />
      )}
      <LeadPicker value={lead} onChange={setLead} choices={[0, 15, 60, 1440, 2 * 1440, 7 * 1440]} />
      <TextAreaField
        label="Notes (optional)"
        name="description"
        rows={2}
        defaultValue={event?.description ?? ''}
        error={fieldErrors.description}
      />
      {event?.rrule && <ScopeChooser value={scope} onChange={setScope} />}
      <div className="flex justify-end">
        <Button type="submit" loading={pending}>
          {event ? 'Save changes' : 'Add to calendar'}
        </Button>
      </div>
    </form>
  );
}

export function AppointmentForm({
  pets,
  contacts,
  today,
  appt,
  defaultDate,
  onSaved,
}: {
  pets: PetOption[];
  contacts: ContactDto[];
  today: string;
  appt?: AppointmentDto;
  defaultDate?: string;
  onSaved: () => void;
}) {
  const [lead, setLead] = useState<number[]>(appt?.leadMinutes ?? [1440, 120]);
  const editablePets = pets.filter((p) => p.canEdit);
  const { submit, pending, fieldErrors, formError } = useSubmit(
    appointmentCreateSchema,
    (input) => {
      if (appt) {
        const { petId: _p, ...patch } = input;
        void _p;
        return apiFetch<AppointmentDto>(`/appointments/${appt.id}`, {
          method: 'PATCH',
          body: patch,
        });
      }
      return apiFetch<AppointmentDto>('/appointments', { body: input });
    },
  );
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const str = (k: string) => String(f.get(k) ?? '').trim() || null;
        const ok = await submit({
          petId: appt?.petId ?? str('petId') ?? '',
          kind: str('kind') ?? 'vet',
          title: str('title') ?? '',
          date: str('date') ?? '',
          startTime: str('startTime') ?? '',
          durationMinutes: Number(f.get('durationMinutes') ?? 60),
          providerContactId: str('providerContactId'),
          location: str('location'),
          reason: str('reason'),
          notes: str('notes'),
          leadMinutes: lead,
        });
        if (ok) onSaved();
      }}
    >
      {formError && <Alert tone="danger">{formError.message}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        {appt ? (
          <TextField label="For" value={appt.petName} disabled readOnly />
        ) : (
          <SelectField
            label="For"
            name="petId"
            defaultValue={editablePets[0]?.id}
            error={fieldErrors.petId}
          >
            {editablePets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </SelectField>
        )}
        <SelectField label="Kind" name="kind" defaultValue={appt?.kind ?? 'vet'}>
          {APPOINTMENT_KINDS.map((k) => (
            <option key={k} value={k}>
              {APPOINTMENT_KIND_LABEL[k]}
            </option>
          ))}
        </SelectField>
      </div>
      <TextField
        label="Title"
        name="title"
        defaultValue={appt?.title}
        placeholder="e.g. Annual checkup"
        error={fieldErrors.title}
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField
          label="Date"
          name="date"
          type="date"
          defaultValue={appt?.localDate ?? defaultDate ?? today}
          error={fieldErrors.date}
        />
        <TextField
          label="Time"
          name="startTime"
          type="time"
          defaultValue={appt?.localTime ?? '09:00'}
          error={fieldErrors.startTime}
        />
        <SelectField
          label="Length"
          name="durationMinutes"
          defaultValue={String(
            appt
              ? Math.round(
                  (new Date(appt.endsAt ?? appt.startsAt).getTime() -
                    new Date(appt.startsAt).getTime()) /
                    60000,
                ) || 60
              : 60,
          )}
        >
          {[15, 30, 45, 60, 90, 120, 180, 240].map((m) => (
            <option key={m} value={m}>
              {m < 60 ? `${m} minutes` : `${m / 60} hour${m === 60 ? '' : 's'}`}
            </option>
          ))}
        </SelectField>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          label="Vet or provider (optional)"
          name="providerContactId"
          defaultValue={appt?.providerContactId ?? ''}
        >
          <option value="">Not chosen</option>
          {contacts.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </SelectField>
        <TextField
          label="Location (optional)"
          name="location"
          defaultValue={appt?.location ?? ''}
          error={fieldErrors.location}
        />
      </div>
      <TextField
        label="Reason (optional)"
        name="reason"
        defaultValue={appt?.reason ?? ''}
        error={fieldErrors.reason}
      />
      <TextAreaField
        label="Notes (optional)"
        name="notes"
        rows={2}
        defaultValue={appt?.notes ?? ''}
        error={fieldErrors.notes}
      />
      <LeadPicker value={lead} onChange={setLead} choices={[60, 120, 1440, 2 * 1440, 7 * 1440]} />
      <div className="flex justify-end">
        <Button type="submit" loading={pending}>
          {appt ? 'Save changes' : 'Add appointment'}
        </Button>
      </div>
    </form>
  );
}
