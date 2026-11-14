'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  PROVENANCE_LABEL,
  medicationCreateSchema,
  parseRRule,
  type ContactDto,
  type MedicationDto,
} from '@pawpilot/shared';
import { apiFetch } from '@/lib/api-client';
import { useSubmit } from '@/lib/use-submit';
import { Alert } from '../ui/alert';
import { Button, ButtonLink } from '../ui/button';
import { CheckboxField, SelectField, TextField } from '../ui/field';
import { TextAreaField } from '../ui/textarea';
import {
  DocumentSelect,
  LeadPicker,
  RecurrencePicker,
  TimesEditor,
  type DocOption,
  type RecurrenceValue,
} from './bits';

/**
 * Add or edit a medication. Dose and frequency are kept exactly as typed (as on the label) —
 * PawPilot never converts or calculates doses. The reminder schedule is separate and optional.
 */
export function MedicationForm({
  petId,
  petName,
  today,
  contacts,
  documents,
  med,
}: {
  petId: string;
  petName: string;
  today: string;
  contacts: ContactDto[];
  documents: DocOption[];
  med?: MedicationDto;
}) {
  const router = useRouter();
  const s = med?.schedule;
  const rule = s ? parseRRule(s.rrule) : null;
  const [withSchedule, setWithSchedule] = useState(Boolean(s) || !med);
  const [times, setTimes] = useState<string[]>(s?.times ?? ['08:00']);
  const [recurrence, setRecurrence] = useState<RecurrenceValue>(
    rule
      ? { freq: rule.freq, interval: rule.interval, byWeekday: rule.byWeekday, until: null }
      : { freq: 'daily', interval: 1 },
  );
  const [lead, setLead] = useState<number[]>(s?.leadMinutes ?? [0]);
  const [remind, setRemind] = useState(s?.remind ?? true);
  const [startsOn, setStartsOn] = useState(s?.startsOn ?? med?.startDate ?? today);

  const { submit, pending, fieldErrors, formError } = useSubmit(
    medicationCreateSchema,
    async (input) => {
      if (med) {
        const { petId: _p, ...patch } = input;
        void _p;
        return apiFetch<MedicationDto>(`/medications/${med.id}`, { method: 'PATCH', body: patch });
      }
      return apiFetch<MedicationDto>('/medications', { body: input });
    },
  );

  return (
    <form
      noValidate
      className="flex flex-col gap-6"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const str = (k: string) => {
          const v = String(f.get(k) ?? '').trim();
          return v === '' ? null : v;
        };
        const num = (k: string) => (str(k) === null ? null : Number(str(k)));
        const saved = await submit({
          petId,
          name: str('name') ?? '',
          dosageText: str('dosageText') ?? '',
          frequencyText: str('frequencyText') ?? '',
          startDate: str('startDate'),
          endDate: str('endDate'),
          instructions: str('instructions'),
          prescribingVetContactId: str('prescribingVetContactId'),
          prescribingVetName: str('prescribingVetName'),
          notes: str('notes'),
          prescriptionDocumentId: documents.length
            ? str('prescriptionDocumentId')
            : (med?.prescriptionDocumentId ?? null),
          refillQuantity: str('refillQuantity'),
          refillsRemaining: num('refillsRemaining'),
          refillDueOn: str('refillDueOn'),
          refillReminderDaysBefore: num('refillReminderDaysBefore'),
          schedule: withSchedule
            ? {
                times,
                recurrence: {
                  freq: recurrence!.freq,
                  interval: recurrence!.interval,
                  byWeekday: recurrence!.byWeekday,
                },
                startsOn,
                endsOn: recurrence?.until ?? str('endDate'),
                leadMinutes: lead,
                remind,
              }
            : null,
        });
        if (saved) {
          router.push(`/pets/${petId}/health/medications/${saved.id}?saved=1`);
          router.refresh();
        }
      }}
    >
      {formError && <Alert tone="danger">{formError.message}</Alert>}
      {med?.provenance === 'document_confirmed' && (
        <Alert tone="info">
          {PROVENANCE_LABEL.document_confirmed}. Changes you make here are saved as yours.
        </Alert>
      )}

      <section className="flex flex-col gap-4 rounded-xl bg-surface p-5 shadow-card">
        <h2 className="text-lg font-bold">The medication</h2>
        <TextField
          label="Name and strength"
          name="name"
          defaultValue={med?.name}
          placeholder="e.g. Apoquel 16 mg"
          error={fieldErrors.name}
        />
        <TextField
          label="Dose — exactly as written on the label"
          name="dosageText"
          defaultValue={med?.dosageText}
          placeholder="e.g. ½ tablet"
          hint="Type it the way your vet or the label says it. PawPilot never changes or calculates doses."
          error={fieldErrors.dosageText}
        />
        <TextField
          label="How often — exactly as written"
          name="frequencyText"
          defaultValue={med?.frequencyText}
          placeholder="e.g. Twice daily with food"
          error={fieldErrors.frequencyText}
        />
        <TextAreaField
          label="Instructions (optional)"
          name="instructions"
          rows={2}
          defaultValue={med?.instructions ?? ''}
          error={fieldErrors.instructions}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Started on (optional)"
            name="startDate"
            type="date"
            defaultValue={med?.startDate ?? ''}
            error={fieldErrors.startDate}
          />
          <TextField
            label="Ends on (optional)"
            name="endDate"
            type="date"
            defaultValue={med?.endDate ?? ''}
            error={fieldErrors.endDate}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            label="Prescribing vet (optional)"
            name="prescribingVetContactId"
            defaultValue={med?.prescribingVetContactId ?? ''}
          >
            <option value="">Not chosen</option>
            {contacts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </SelectField>
          <TextField
            label="…or type a name"
            name="prescribingVetName"
            defaultValue={med?.prescribingVetName ?? ''}
            error={fieldErrors.prescribingVetName}
          />
        </div>
        <TextAreaField
          label="Notes (optional)"
          name="notes"
          rows={2}
          defaultValue={med?.notes ?? ''}
          error={fieldErrors.notes}
        />
        <DocumentSelect
          label="Prescription (optional)"
          name="prescriptionDocumentId"
          documents={documents}
          defaultValue={med?.prescriptionDocumentId}
        />
      </section>

      <section className="flex flex-col gap-4 rounded-xl bg-surface p-5 shadow-card">
        <div>
          <h2 className="text-lg font-bold">Dose schedule and reminders</h2>
          <p className="text-[15px] text-muted">
            Shows each dose on the calendar so anyone caring for {petName} can log it.
          </p>
        </div>
        <CheckboxField
          label="Put this medication on a schedule"
          checked={withSchedule}
          onChange={(e) => setWithSchedule(e.target.checked)}
        />
        {withSchedule && (
          <div className="flex flex-col gap-4">
            <TimesEditor value={times} onChange={setTimes} error={fieldErrors['schedule.times']} />
            <RecurrencePicker
              value={recurrence}
              onChange={(v) => setRecurrence(v ?? { freq: 'daily', interval: 1 })}
              startDate={startsOn}
              allowNone={false}
              error={fieldErrors['schedule.recurrence']}
            />
            <TextField
              label="First dose on"
              type="date"
              value={startsOn}
              onChange={(e) => setStartsOn(e.target.value)}
              error={fieldErrors['schedule.startsOn']}
            />
            <CheckboxField
              label="Send reminders for each dose"
              checked={remind}
              onChange={(e) => setRemind(e.target.checked)}
            />
            {remind && <LeadPicker value={lead} onChange={setLead} choices={[0, 5, 15, 30, 60]} />}
          </div>
        )}
      </section>

      <section className="flex flex-col gap-4 rounded-xl bg-surface p-5 shadow-card">
        <h2 className="text-lg font-bold">Refills (optional)</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Quantity per fill"
            name="refillQuantity"
            defaultValue={med?.refillQuantity ?? ''}
            placeholder="e.g. 30 tablets"
            error={fieldErrors.refillQuantity}
          />
          <TextField
            label="Refills left"
            name="refillsRemaining"
            type="number"
            min={0}
            max={99}
            defaultValue={med?.refillsRemaining ?? ''}
            error={fieldErrors.refillsRemaining}
          />
          <TextField
            label="Next refill needed by"
            name="refillDueOn"
            type="date"
            defaultValue={med?.refillDueOn ?? ''}
            error={fieldErrors.refillDueOn}
          />
          <TextField
            label="Remind me this many days before"
            name="refillReminderDaysBefore"
            type="number"
            min={0}
            max={60}
            defaultValue={med?.refillReminderDaysBefore ?? 3}
            error={fieldErrors.refillReminderDaysBefore}
          />
        </div>
      </section>

      <div className="flex flex-wrap justify-end gap-3">
        <ButtonLink
          href={
            med
              ? `/pets/${petId}/health/medications/${med.id}`
              : `/pets/${petId}/health?tab=medications`
          }
          variant="secondary"
        >
          Cancel
        </ButtonLink>
        <Button type="submit" loading={pending}>
          {med ? 'Save changes' : 'Add medication'}
        </Button>
      </div>
    </form>
  );
}
