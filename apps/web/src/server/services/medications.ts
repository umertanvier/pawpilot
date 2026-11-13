import 'server-only';
import {
  AppError,
  addDays,
  describeRecurrence,
  formatTimeOfDay,
  localParts,
  zonedTimeToUtc,
  parseRRule,
  toRRule,
  type AdherenceRowDto,
  type MedicationDto,
  type MedicationLogDto,
  type OccurrenceStatus,
  type RefillDto,
  type ScheduleDto,
} from '@pawpilot/shared';
import type { z } from 'zod';
import type {
  discontinueSchema,
  medicationCreateSchema,
  medicationLogSchema,
  medicationScheduleSchema,
  medicationUpdateSchema,
  refillSchema,
} from '@pawpilot/shared';
import type { AuthContext } from '../auth';
import { now } from '../clock';
import { withService, withUser, type Tx } from '../db';
import {
  materializeReminders,
  reminderMoments,
  saveReminder,
  timesOf,
  type ReminderRow,
} from './reminders';

/**
 * Medications (Module 7). Doses and frequencies are kept exactly as written — PawPilot never
 * calculates, changes or recommends a dose. Reminders and "what actually happened" are separate.
 */

type MedRow = {
  id: string;
  household_id: string;
  pet_id: string;
  pet_name: string;
  name: string;
  dosage_text: string;
  frequency_text: string;
  start_date: string | null;
  end_date: string | null;
  instructions: string | null;
  prescribing_vet_contact_id: string | null;
  prescribing_vet_name: string | null;
  notes: string | null;
  prescription_document_id: string | null;
  refill_quantity: string | null;
  refills_remaining: number | null;
  refill_due_on: string | null;
  refill_reminder_days_before: number | null;
  status: MedicationDto['status'];
  discontinued_at: Date | null;
  discontinued_reason: string | null;
  provenance: MedicationDto['provenance'];
  source_document_id: string | null;
  created_at: Date;
  updated_at: Date;
  can_edit: boolean;
  can_log: boolean;
  schedule_id: string | null;
  schedule_remind: boolean | null;
  reminder: ReminderRow | null;
};

const SELECT = (tx: Tx) => tx`
  select m.*, p.name as pet_name,
         public.pp_has_pet_perm(m.pet_id, 'edit_records') as can_edit,
         public.pp_has_pet_perm(m.pet_id, 'complete_tasks') as can_log,
         s.id as schedule_id, s.remind as schedule_remind,
         (select to_jsonb(r) from public.reminders r where r.id = s.reminder_id) as reminder
    from public.medications m
    join public.pets p on p.id = m.pet_id
    left join public.medication_schedules s on s.medication_id = m.id`;

function scheduleDto(row: MedRow): ScheduleDto | null {
  const r = row.reminder;
  if (!row.schedule_id || !r) return null;
  const times = timesOf(r);
  return {
    id: row.schedule_id,
    reminderId: r.id,
    times,
    rrule: r.rrule ?? 'FREQ=DAILY;INTERVAL=1',
    startsOn: r.start_date,
    endsOn: r.until_date,
    timezone: r.timezone,
    leadMinutes: r.lead_minutes,
    remind: Boolean(row.schedule_remind),
    description: `${describeRecurrence(parseRRule(r.rrule), r.start_date)} at ${times.map(formatTimeOfDay).join(', ')}`,
  };
}

function toDto(m: MedRow): MedicationDto {
  const t = now();
  const next =
    m.reminder && m.status === 'active' && m.reminder.active
      ? reminderMoments(
          {
            ...m.reminder,
            dtstart: m.reminder.dtstart ? new Date(m.reminder.dtstart) : null,
          } as ReminderRow,
          t,
          new Date(t.getTime() + 8 * 86_400_000),
        )[0]
      : undefined;
  return {
    id: m.id,
    petId: m.pet_id,
    petName: m.pet_name,
    name: m.name,
    dosageText: m.dosage_text,
    frequencyText: m.frequency_text,
    startDate: m.start_date,
    endDate: m.end_date,
    instructions: m.instructions,
    prescribingVetContactId: m.prescribing_vet_contact_id,
    prescribingVetName: m.prescribing_vet_name,
    notes: m.notes,
    prescriptionDocumentId: m.prescription_document_id,
    refillQuantity: m.refill_quantity,
    refillsRemaining: m.refills_remaining,
    refillDueOn: m.refill_due_on,
    refillReminderDaysBefore: m.refill_reminder_days_before,
    status: m.status,
    discontinuedAt: m.discontinued_at ? new Date(m.discontinued_at).toISOString() : null,
    discontinuedReason: m.discontinued_reason,
    provenance: m.provenance,
    sourceDocumentId: m.source_document_id,
    schedule: scheduleDto(m),
    nextDose: next ? next.toISOString() : null,
    createdAt: new Date(m.created_at).toISOString(),
    updatedAt: new Date(m.updated_at).toISOString(),
    canEdit: m.can_edit,
    canLog: m.can_log,
  };
}

export async function listMedications(
  ctx: AuthContext,
  opts: { petId?: string; status?: string } = {},
): Promise<MedicationDto[]> {
  return withUser(ctx, async (tx) => {
    const rows = await tx<MedRow[]>`
      ${SELECT(tx)}
       where true ${opts.petId ? tx`and m.pet_id = ${opts.petId}` : tx``}
         ${opts.status === 'active' ? tx`and m.status = 'active'` : opts.status === 'past' ? tx`and m.status <> 'active'` : tx``}
       order by (m.status = 'active') desc, lower(m.name)`;
    return rows.map(toDto);
  });
}

async function load(tx: Tx, id: string): Promise<MedRow> {
  const [m] = await tx<MedRow[]>`${SELECT(tx)} where m.id = ${id}`;
  if (!m) throw new AppError('NOT_FOUND', 'We couldn’t find that medication.');
  return m;
}

export async function getMedication(ctx: AuthContext, id: string): Promise<MedicationDto> {
  return withUser(ctx, async (tx) => toDto(await load(tx, id)));
}

async function petInfo(tx: Tx, petId: string) {
  const [p] = await tx<
    { household_id: string; name: string; timezone: string; can_edit: boolean }[]
  >`
    select p.household_id, p.name, h.timezone, public.pp_has_pet_perm(p.id, 'edit_records') as can_edit
      from public.pets p join public.households h on h.id = p.household_id where p.id = ${petId}`;
  if (!p)
    throw new AppError('VALIDATION_FAILED', undefined, {
      fields: { petId: 'Please choose one of your pets.' },
    });
  if (!p.can_edit)
    throw new AppError('FORBIDDEN', 'You don’t have permission to change this pet’s records.');
  return p;
}

type Schedule = z.output<typeof medicationScheduleSchema>;

async function syncSchedule(
  tx: Tx,
  med: {
    id: string;
    household_id: string;
    pet_id: string;
    name: string;
    dosage_text: string;
    frequency_text: string;
    status: string;
  },
  petName: string,
  tz: string,
  schedule: Schedule | null | undefined,
) {
  if (schedule === undefined) {
    // Keep the schedule, but refresh its wording and on/off state.
    await tx`update public.reminders r set title = ${`${med.name} for ${petName}`}, body = ${`${med.dosage_text} — ${med.frequency_text}`},
               active = (${med.status === 'active'} and s.remind)
               from public.medication_schedules s where s.medication_id = ${med.id} and r.id = s.reminder_id`;
    return;
  }
  const [existing] = await tx<
    { id: string; reminder_id: string }[]
  >`select id, reminder_id from public.medication_schedules where medication_id = ${med.id}`;
  if (schedule === null) {
    if (existing) await tx`delete from public.reminders where id = ${existing.reminder_id}`; // cascades the schedule
    return;
  }
  const reminderId = await saveReminder(tx, existing?.reminder_id ?? null, {
    householdId: med.household_id,
    petId: med.pet_id,
    sourceType: 'medication_schedule',
    sourceId: med.id,
    category: 'medication',
    title: `${med.name} for ${petName}`,
    body: `${med.dosage_text} — ${med.frequency_text}`,
    rrule: toRRule({ ...schedule.recurrence, until: undefined, count: undefined }),
    times: schedule.times,
    startDate: schedule.startsOn,
    untilDate: schedule.endsOn ?? null,
    timezone: tz,
    leadMinutes: schedule.leadMinutes,
    active: med.status === 'active' && schedule.remind,
  });
  if (existing)
    await tx`update public.medication_schedules set reminder_id = ${reminderId}, remind = ${schedule.remind} where id = ${existing.id}`;
  else
    await tx`insert into public.medication_schedules (household_id, medication_id, pet_id, reminder_id, remind)
             values (${med.household_id}, ${med.id}, ${med.pet_id}, ${reminderId}, ${schedule.remind})`;
}

/** One-off "time to refill" reminder, N days before the refill date. */
async function syncRefillReminder(
  tx: Tx,
  med: MedRow | (Omit<MedRow, 'pet_name'> & { pet_name?: string }),
  petName: string,
  tz: string,
) {
  const [existing] = await tx<
    { id: string }[]
  >`select id from public.reminders where source_type = 'refill' and source_id = ${med.id}`;
  if (!med.refill_due_on || med.status !== 'active') {
    if (existing) await tx`delete from public.reminders where id = ${existing.id}`;
    return;
  }
  const day = addDays(med.refill_due_on, -(med.refill_reminder_days_before ?? 3));
  await saveReminder(tx, existing?.id ?? null, {
    householdId: med.household_id,
    petId: med.pet_id,
    sourceType: 'refill',
    sourceId: med.id,
    category: 'medication',
    title: `Refill ${med.name} for ${petName}`,
    body: `Refill due ${med.refill_due_on}${med.refill_quantity ? ` (${med.refill_quantity})` : ''}`,
    rrule: null,
    times: ['09:00'],
    startDate: day,
    timezone: tz,
    leadMinutes: [0],
  });
}

const COLS = {
  name: 'name',
  dosageText: 'dosage_text',
  frequencyText: 'frequency_text',
  startDate: 'start_date',
  endDate: 'end_date',
  instructions: 'instructions',
  prescribingVetContactId: 'prescribing_vet_contact_id',
  prescribingVetName: 'prescribing_vet_name',
  notes: 'notes',
  prescriptionDocumentId: 'prescription_document_id',
  refillQuantity: 'refill_quantity',
  refillsRemaining: 'refills_remaining',
  refillDueOn: 'refill_due_on',
  refillReminderDaysBefore: 'refill_reminder_days_before',
} as const;

function columns(input: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const [k, c] of Object.entries(COLS)) if (input[k] !== undefined) out[c] = input[k];
  return out;
}

export async function createMedication(
  ctx: AuthContext,
  input: z.output<typeof medicationCreateSchema>,
  extra: {
    provenance?: 'owner_entered' | 'document_confirmed';
    sourceDocumentId?: string | null;
  } = {},
): Promise<MedicationDto> {
  const id = await withUser(ctx, async (tx) => {
    const pet = await petInfo(tx, input.petId);
    const id = crypto.randomUUID();
    await tx`insert into public.medications ${tx({
      id,
      household_id: pet.household_id,
      pet_id: input.petId,
      ...columns(input as Record<string, unknown>),
      provenance: extra.provenance ?? 'owner_entered',
      source_document_id: extra.sourceDocumentId ?? null,
    })}`;
    const med = await load(tx, id);
    await syncSchedule(tx, med, pet.name, pet.timezone, input.schedule ?? null);
    await syncRefillReminder(tx, med, pet.name, pet.timezone);
    return id;
  });
  await materializeReminders({ reminderIds: await reminderIdsFor(ctx, id) });
  return getMedication(ctx, id);
}

async function reminderIdsFor(ctx: AuthContext, medId: string): Promise<string[]> {
  return withUser(ctx, async (tx) =>
    (
      await tx<
        { id: string }[]
      >`select id from public.reminders where source_id = ${medId} and source_type in ('medication_schedule', 'refill')`
    ).map((r) => r.id),
  );
}

export async function updateMedication(
  ctx: AuthContext,
  id: string,
  input: z.output<typeof medicationUpdateSchema>,
): Promise<MedicationDto> {
  await withUser(ctx, async (tx) => {
    const before = await load(tx, id);
    const pet = await petInfo(tx, before.pet_id);
    const cols = columns(input as Record<string, unknown>);
    if (Object.keys(cols).length)
      await tx`update public.medications set ${tx(cols)} where id = ${id}`;
    const med = await load(tx, id);
    if (med.start_date && med.end_date && med.end_date < med.start_date)
      throw new AppError('VALIDATION_FAILED', undefined, {
        fields: { endDate: 'The end date must be on or after the start date.' },
      });
    await syncSchedule(tx, med, pet.name, pet.timezone, input.schedule);
    await syncRefillReminder(tx, med, pet.name, pet.timezone);
  });
  await materializeReminders({ reminderIds: await reminderIdsFor(ctx, id) });
  return getMedication(ctx, id);
}

export async function setMedicationStatus(
  ctx: AuthContext,
  id: string,
  input: z.output<typeof discontinueSchema> | { status: 'active' },
): Promise<MedicationDto> {
  await withUser(ctx, async (tx) => {
    const before = await load(tx, id);
    const pet = await petInfo(tx, before.pet_id);
    if (input.status === 'active') {
      await tx`update public.medications set status = 'active', discontinued_at = null, discontinued_reason = null where id = ${id}`;
    } else {
      await tx`update public.medications
                  set status = ${input.status}, discontinued_at = ${now()}, discontinued_reason = ${'reason' in input ? (input.reason ?? null) : null}
                where id = ${id}`;
    }
    const med = await load(tx, id);
    await syncSchedule(tx, med, pet.name, pet.timezone, undefined);
    await syncRefillReminder(tx, med, pet.name, pet.timezone);
  });
  await materializeReminders({ reminderIds: await reminderIdsFor(ctx, id) });
  return getMedication(ctx, id);
}

export async function deleteMedication(ctx: AuthContext, id: string): Promise<void> {
  await withUser(ctx, async (tx) => {
    const m = await load(tx, id);
    if (!m.can_edit)
      throw new AppError('FORBIDDEN', 'You don’t have permission to delete this medication.');
    await tx`delete from public.reminders where source_id = ${id} and source_type in ('medication_schedule', 'refill')`;
    await tx`delete from public.medications where id = ${id}`;
  });
}

// ── Dose logs ───────────────────────────────────────────────────────────────
type LogRow = {
  id: string;
  status: 'given' | 'skipped';
  occurrence_id: string | null;
  scheduled_for: Date | null;
  administered_at: Date;
  logged_by_name: string | null;
  note: string | null;
  skip_reason: string | null;
};
const logDto = (l: LogRow): MedicationLogDto => ({
  id: l.id,
  status: l.status,
  occurrenceId: l.occurrence_id,
  scheduledFor: l.scheduled_for ? new Date(l.scheduled_for).toISOString() : null,
  administeredAt: new Date(l.administered_at).toISOString(),
  loggedBy: l.logged_by_name,
  note: l.note,
  skipReason: l.skip_reason,
});
const LOGS = (tx: Tx) => tx`
  select l.id, l.status, l.occurrence_id, o.scheduled_for, l.administered_at, l.note, l.skip_reason,
         coalesce(nullif(pr.display_name, ''), pr.full_name) as logged_by_name
    from public.medication_logs l
    left join public.reminder_occurrences o on o.id = l.occurrence_id
    left join public.profiles pr on pr.id = l.logged_by`;

export async function listDoseLogs(
  ctx: AuthContext,
  medicationId: string,
  limit = 100,
): Promise<MedicationLogDto[]> {
  return withUser(ctx, async (tx) => {
    await load(tx, medicationId);
    return (
      await tx<
        LogRow[]
      >`${LOGS(tx)} where l.medication_id = ${medicationId} order by l.administered_at desc limit ${limit}`
    ).map(logDto);
  });
}

/** A dose given or skipped outside the schedule (or with no schedule at all). */
export async function addDoseLog(
  ctx: AuthContext,
  medicationId: string,
  input: z.output<typeof medicationLogSchema>,
): Promise<MedicationLogDto> {
  return withUser(ctx, async (tx) => {
    const m = await load(tx, medicationId);
    if (!m.can_log)
      throw new AppError('FORBIDDEN', 'You don’t have permission to log doses for this pet.');
    const at = input.administeredAt ? new Date(input.administeredAt) : now();
    if (at.getTime() > now().getTime() + 5 * 60_000)
      throw new AppError('VALIDATION_FAILED', undefined, {
        fields: { administeredAt: 'A dose can’t be logged in the future.' },
      });
    const [l] = await tx<{ id: string }[]>`
      insert into public.medication_logs (household_id, pet_id, medication_id, status, administered_at, note, skip_reason, logged_by)
      values (${m.household_id}, ${m.pet_id}, ${m.id}, ${input.status}, ${at}, ${input.note ?? null}, ${input.skipReason ?? null}, ${ctx.userId})
      returning id`;
    return logDto((await tx<LogRow[]>`${LOGS(tx)} where l.id = ${l!.id}`)[0]!);
  });
}

export async function deleteDoseLog(ctx: AuthContext, logId: string): Promise<void> {
  const occ = await withUser(ctx, async (tx) => {
    const [l] = await tx<
      { occurrence_id: string | null }[]
    >`delete from public.medication_logs where id = ${logId} returning occurrence_id`;
    if (!l)
      throw new AppError('NOT_FOUND', 'That log entry was not found, or you can’t remove it.');
    return l.occurrence_id;
  });
  if (occ) {
    await withService(
      (tx) => tx`
      update public.reminder_occurrences set status = case when scheduled_for <= ${now()} then 'notified'::public.pp_occurrence_status else 'scheduled' end,
             completed_at = null, completed_by = null where id = ${occ}`,
    );
  }
}

// ── Refills ─────────────────────────────────────────────────────────────────
export async function addRefill(
  ctx: AuthContext,
  medicationId: string,
  input: z.output<typeof refillSchema>,
): Promise<MedicationDto> {
  await withUser(ctx, async (tx) => {
    const m = await load(tx, medicationId);
    const pet = await petInfo(tx, m.pet_id);
    await tx`insert into public.refill_events (household_id, pet_id, medication_id, refilled_on, quantity, notes)
             values (${m.household_id}, ${m.pet_id}, ${m.id}, ${input.refilledOn}, ${input.quantity ?? null}, ${input.notes ?? null})`;
    const cols: Record<string, unknown> = {};
    if (input.nextRefillDueOn !== undefined) cols.refill_due_on = input.nextRefillDueOn;
    if (input.refillsRemaining !== undefined) cols.refills_remaining = input.refillsRemaining;
    else if (m.refills_remaining && m.refills_remaining > 0)
      cols.refills_remaining = m.refills_remaining - 1;
    if (Object.keys(cols).length)
      await tx`update public.medications set ${tx(cols)} where id = ${m.id}`;
    await syncRefillReminder(tx, await load(tx, m.id), pet.name, pet.timezone);
  });
  await materializeReminders({ reminderIds: await reminderIdsFor(ctx, medicationId) });
  return getMedication(ctx, medicationId);
}

export async function listRefills(ctx: AuthContext, medicationId: string): Promise<RefillDto[]> {
  return withUser(ctx, async (tx) => {
    await load(tx, medicationId);
    const rows = await tx<
      {
        id: string;
        refilled_on: string;
        quantity: string | null;
        notes: string | null;
        by: string | null;
      }[]
    >`
      select r.id, r.refilled_on, r.quantity, r.notes, coalesce(nullif(pr.display_name, ''), pr.full_name) as by
        from public.refill_events r left join public.profiles pr on pr.id = r.created_by
       where r.medication_id = ${medicationId} order by r.refilled_on desc, r.created_at desc`;
    return rows.map((r) => ({
      id: r.id,
      refilledOn: r.refilled_on,
      quantity: r.quantity,
      notes: r.notes,
      createdBy: r.by,
    }));
  });
}

// ── Adherence history (Module 17) ───────────────────────────────────────────
/**
 * Every scheduled dose in the period with: the reminder's status, whether it was delivered
 * (where we know), and what was logged. An unanswered reminder is shown as "Not logged" —
 * never as "not given".
 */
export async function adherence(
  ctx: AuthContext,
  medicationId: string,
  days: { fromDate: string; toDate: string },
): Promise<AdherenceRowDto[]> {
  return (await adherenceWithZone(ctx, medicationId, days)).rows;
}

export async function adherenceWithZone(
  ctx: AuthContext,
  medicationId: string,
  days: { fromDate: string; toDate: string },
): Promise<{ rows: AdherenceRowDto[]; timezone: string }> {
  const data = await withUser(ctx, async (tx) => {
    const m = await load(tx, medicationId);
    // Whole local days in the household's time zone.
    const [h] = await tx<
      { timezone: string }[]
    >`select timezone from public.households where id = ${m.household_id}`;
    const tz = m.reminder?.timezone ?? h?.timezone ?? 'America/New_York';
    const range = {
      from: zonedTimeToUtc(days.fromDate, '00:00', tz),
      to: new Date(zonedTimeToUtc(addDays(days.toDate, 1), '00:00', tz).getTime() - 1),
    };
    const to = new Date(Math.min(range.to.getTime(), now().getTime()));
    const occ = await tx<{ id: string; scheduled_for: Date; status: OccurrenceStatus }[]>`
      select o.id, o.scheduled_for, o.status
        from public.reminder_occurrences o
        join public.medication_schedules s on s.reminder_id = o.reminder_id
       where s.medication_id = ${medicationId} and o.scheduled_for between ${range.from} and ${to}`;
    const logs = (
      await tx<LogRow[]>`${LOGS(tx)} where l.medication_id = ${medicationId}
                           and l.administered_at between ${new Date(range.from.getTime() - 86_400_000)} and ${new Date(to.getTime() + 86_400_000)}`
    ).map(logDto);
    return { m, to, occ, logs, range, tz };
  });
  // Delivery records are server-only; the person may see them for doses they can already see.
  const deliveries = new Map<string, string>();
  if (data.occ.length) {
    const rows = await withService(
      (tx) => tx<{ occurrence_id: string; status: string }[]>`
        select distinct on (n.occurrence_id) n.occurrence_id, d.status::text
          from public.notifications n join public.notification_deliveries d on d.notification_id = n.id and d.channel = 'push'
         where n.occurrence_id = any(${data.occ.map((o) => o.id)})
         order by n.occurrence_id, (d.status = 'delivered') desc, (d.status = 'sent') desc`,
    );
    for (const r of rows) deliveries.set(r.occurrence_id, r.status);
  }
  const { m, to, occ, logs, range, tz } = data;
  const byOcc = new Map(logs.filter((l) => l.occurrenceId).map((l) => [l.occurrenceId!, l]));
  const occByTime = new Map(occ.map((o) => [new Date(o.scheduled_for).toISOString(), o]));
  const rows: AdherenceRowDto[] = [];
  const scheduled = m.reminder
    ? reminderMoments({ ...m.reminder, dtstart: null } as ReminderRow, range.from, to)
    : [];
  const seen = new Set<string>();
  for (const at of scheduled) {
    const o = occByTime.get(at.toISOString());
    if (o) seen.add(o.id);
    rows.push({
      at: at.toISOString(),
      scheduled: true,
      reminder: o ? o.status : 'unanswered',
      delivery: o ? (deliveries.get(o.id) ?? null) : null,
      log: o ? (byOcc.get(o.id) ?? null) : null,
    });
  }
  // Occurrences from an earlier version of the schedule still count as history.
  for (const o of occ)
    if (!seen.has(o.id))
      rows.push({
        at: new Date(o.scheduled_for).toISOString(),
        scheduled: true,
        reminder: o.status,
        delivery: deliveries.get(o.id) ?? null,
        log: byOcc.get(o.id) ?? null,
      });
  for (const l of logs)
    if (
      !l.occurrenceId &&
      new Date(l.administeredAt) >= range.from &&
      new Date(l.administeredAt) <= to
    )
      rows.push({ at: l.administeredAt, scheduled: false, reminder: null, delivery: null, log: l });
  return { rows: rows.sort((a, b) => b.at.localeCompare(a.at)), timezone: tz };
}

const STATUS_WORDS: Record<string, string> = {
  scheduled: 'Upcoming',
  notified: 'Reminder sent',
  acknowledged: 'Seen',
  completed: 'Logged',
  skipped: 'Logged as skipped',
  unanswered: 'Not logged',
  cancelled: 'Cancelled',
};

const csvCell = (v: unknown) => {
  const s = v == null ? '' : String(v);
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
};

/** Dose history as a spreadsheet. "Not logged" means nobody recorded it — not that it wasn't given. */
export function adherenceCsv(med: MedicationDto, rows: AdherenceRowDto[], tz: string): string {
  const fmt = (iso: string) => {
    const p = localParts(new Date(iso), tz);
    return `${p.date} ${p.time}`;
  };
  const header = [
    'Scheduled time',
    'Medication',
    'Dosage (as written)',
    'Reminder',
    'Logged as',
    'Logged at',
    'Logged by',
    'Note',
  ];
  const lines = rows.map((r) =>
    [
      r.scheduled ? fmt(r.at) : 'Not scheduled',
      med.name,
      med.dosageText,
      r.reminder ? (STATUS_WORDS[r.reminder] ?? r.reminder) : '',
      r.log ? (r.log.status === 'given' ? 'Given' : 'Skipped') : 'Not logged',
      r.log ? fmt(r.log.administeredAt) : '',
      r.log?.loggedBy ?? '',
      [r.log?.note, r.log?.skipReason].filter(Boolean).join(' — '),
    ]
      .map(csvCell)
      .join(','),
  );
  return '\ufeff' + [header.map(csvCell).join(','), ...lines].join('\r\n') + '\r\n';
}
