import 'server-only';
import {
  AppError,
  addDays,
  describeRecurrence,
  dueStatus,
  localParts,
  parseRRule,
  toRRule,
  todayIn,
  zonedTimeToUtc,
  type AppointmentDto,
  type OccurrenceStatus,
  type PreventiveDto,
  type VaccinationDto,
} from '@pawpilot/shared';
import type { z } from 'zod';
import type {
  appointmentCreateSchema,
  appointmentUpdateSchema,
  preventiveCreateSchema,
  preventiveUpdateSchema,
  vaccinationCreateSchema,
  vaccinationUpdateSchema,
} from '@pawpilot/shared';
import type { AuthContext } from '../auth';
import { now } from '../clock';
import { withUser, type Tx } from '../db';
import { materializeReminders, saveReminder } from './reminders';

/**
 * Vaccinations, preventive care and appointments (Modules 8 & 11).
 * Vaccine due dates are only ever what the owner typed or a document they confirmed — PawPilot
 * never works one out (the database refuses anything else).
 */

async function petInfo(tx: Tx, petId: string, write = true) {
  const [p] = await tx<
    { household_id: string; name: string; timezone: string; can_edit: boolean }[]
  >`
    select p.household_id, p.name, h.timezone, public.pp_has_pet_perm(p.id, 'edit_records') as can_edit
      from public.pets p join public.households h on h.id = p.household_id where p.id = ${petId}`;
  if (!p)
    throw new AppError(write ? 'VALIDATION_FAILED' : 'NOT_FOUND', undefined, {
      fields: { petId: 'Please choose one of your pets.' },
    });
  if (write && !p.can_edit)
    throw new AppError('FORBIDDEN', 'You don’t have permission to change this pet’s records.');
  return p;
}

// ── Vaccinations ────────────────────────────────────────────────────────────
type VacRow = {
  id: string;
  household_id: string;
  pet_id: string;
  pet_name: string;
  timezone: string;
  vaccine_name: string;
  administered_on: string;
  next_due_on: string | null;
  next_due_provenance: VaccinationDto['nextDueProvenance'];
  clinic_contact_id: string | null;
  clinic_name: string | null;
  lot_number: string | null;
  notes: string | null;
  provenance: VaccinationDto['provenance'];
  source_document_id: string | null;
  reminder_id: string | null;
  can_edit: boolean;
};
const VAC = (tx: Tx) => tx`
  select v.*, p.name as pet_name, h.timezone, c.name as clinic_name, public.pp_has_pet_perm(v.pet_id, 'edit_records') as can_edit
    from public.vaccinations v join public.pets p on p.id = v.pet_id join public.households h on h.id = v.household_id
    left join public.contacts c on c.id = v.clinic_contact_id`;
const vacDto = (v: VacRow): VaccinationDto => ({
  id: v.id,
  petId: v.pet_id,
  petName: v.pet_name,
  vaccineName: v.vaccine_name,
  administeredOn: v.administered_on,
  nextDueOn: v.next_due_on,
  nextDueProvenance: v.next_due_provenance,
  clinicContactId: v.clinic_contact_id,
  clinicName: v.clinic_name,
  lotNumber: v.lot_number,
  notes: v.notes,
  provenance: v.provenance,
  sourceDocumentId: v.source_document_id,
  reminderId: v.reminder_id,
  dueStatus: dueStatus(v.next_due_on, todayIn(v.timezone, now())),
  canEdit: v.can_edit,
});

export async function listVaccinations(
  ctx: AuthContext,
  petId?: string,
): Promise<VaccinationDto[]> {
  return withUser(ctx, async (tx) =>
    (
      await tx<
        VacRow[]
      >`${VAC(tx)} where true ${petId ? tx`and v.pet_id = ${petId}` : tx``} order by v.administered_on desc, v.created_at desc`
    ).map(vacDto),
  );
}

async function syncVaccineReminder(tx: Tx, v: VacRow, remind: boolean, daysBefore: number) {
  if (!v.next_due_on || !remind) {
    if (v.reminder_id) {
      await tx`update public.vaccinations set reminder_id = null where id = ${v.id}`;
      await tx`delete from public.reminders where id = ${v.reminder_id}`;
    }
    return null;
  }
  const id = await saveReminder(tx, v.reminder_id, {
    householdId: v.household_id,
    petId: v.pet_id,
    sourceType: 'vaccination_due',
    sourceId: v.id,
    category: 'vaccination',
    title: `${v.vaccine_name} due for ${v.pet_name}`,
    body: `Due ${v.next_due_on} (date ${v.next_due_provenance === 'document_confirmed' ? 'from a document you confirmed' : 'you entered'}).`,
    rrule: null,
    times: ['09:00'],
    startDate: v.next_due_on,
    timezone: v.timezone,
    leadMinutes: daysBefore > 0 ? [daysBefore * 1440, 0] : [0],
  });
  if (id !== v.reminder_id)
    await tx`update public.vaccinations set reminder_id = ${id} where id = ${v.id}`;
  return id;
}

export async function createVaccination(
  ctx: AuthContext,
  input: z.output<typeof vaccinationCreateSchema>,
  extra: {
    provenance?: 'owner_entered' | 'document_confirmed';
    nextDueProvenance?: 'owner_entered' | 'document_confirmed';
  } = {},
): Promise<VaccinationDto> {
  const { id, reminder } = await withUser(ctx, async (tx) => {
    const pet = await petInfo(tx, input.petId);
    const id = crypto.randomUUID();
    await tx`insert into public.vaccinations ${tx({
      id,
      household_id: pet.household_id,
      pet_id: input.petId,
      vaccine_name: input.vaccineName,
      administered_on: input.administeredOn,
      next_due_on: input.nextDueOn ?? null,
      next_due_provenance: input.nextDueOn ? (extra.nextDueProvenance ?? 'owner_entered') : null,
      clinic_contact_id: input.clinicContactId ?? null,
      lot_number: input.lotNumber ?? null,
      notes: input.notes ?? null,
      provenance: extra.provenance ?? 'owner_entered',
      source_document_id: input.sourceDocumentId ?? null,
    })}`;
    const [v] = await tx<VacRow[]>`${VAC(tx)} where v.id = ${id}`;
    return {
      id,
      reminder: await syncVaccineReminder(tx, v!, input.remind, input.remindDaysBefore),
    };
  });
  if (reminder) await materializeReminders({ reminderIds: [reminder] });
  return getVaccination(ctx, id);
}

export async function getVaccination(ctx: AuthContext, id: string): Promise<VaccinationDto> {
  return withUser(ctx, async (tx) => {
    const [v] = await tx<VacRow[]>`${VAC(tx)} where v.id = ${id}`;
    if (!v) throw new AppError('NOT_FOUND', 'We couldn’t find that vaccination.');
    return vacDto(v);
  });
}

export async function updateVaccination(
  ctx: AuthContext,
  id: string,
  input: z.output<typeof vaccinationUpdateSchema>,
): Promise<VaccinationDto> {
  const reminder = await withUser(ctx, async (tx) => {
    const [before] = await tx<VacRow[]>`${VAC(tx)} where v.id = ${id}`;
    if (!before) throw new AppError('NOT_FOUND', 'We couldn’t find that vaccination.');
    if (!before.can_edit)
      throw new AppError('FORBIDDEN', 'You don’t have permission to change this pet’s records.');
    const cols: Record<string, unknown> = {};
    if (input.vaccineName !== undefined) cols.vaccine_name = input.vaccineName;
    if (input.administeredOn !== undefined) cols.administered_on = input.administeredOn;
    if (input.nextDueOn !== undefined) {
      cols.next_due_on = input.nextDueOn;
      // A due date you type yourself is yours; only an unchanged confirmed date keeps "from a document".
      cols.next_due_provenance =
        input.nextDueOn === null
          ? null
          : input.nextDueOn === before.next_due_on
            ? before.next_due_provenance
            : 'owner_entered';
    }
    if (input.clinicContactId !== undefined) cols.clinic_contact_id = input.clinicContactId;
    if (input.lotNumber !== undefined) cols.lot_number = input.lotNumber;
    if (input.notes !== undefined) cols.notes = input.notes;
    const administered = (cols.administered_on as string | undefined) ?? before.administered_on;
    const due =
      cols.next_due_on !== undefined ? (cols.next_due_on as string | null) : before.next_due_on;
    if (due && due <= administered)
      throw new AppError('VALIDATION_FAILED', undefined, {
        fields: { nextDueOn: 'The next due date must be after the date it was given.' },
      });
    if (Object.keys(cols).length)
      await tx`update public.vaccinations set ${tx(cols)} where id = ${id}`;
    const [v] = await tx<VacRow[]>`${VAC(tx)} where v.id = ${id}`;
    const [r] = before.reminder_id
      ? await tx<
          { lead: number[] }[]
        >`select lead_minutes as lead from public.reminders where id = ${before.reminder_id}`
      : [];
    const currentDays = r ? Math.max(...r.lead) / 1440 : 14;
    return syncVaccineReminder(
      tx,
      v!,
      input.remind ?? (before.reminder_id !== null || !before.next_due_on),
      input.remindDaysBefore ?? currentDays,
    );
  });
  if (reminder) await materializeReminders({ reminderIds: [reminder] });
  return getVaccination(ctx, id);
}

export async function deleteVaccination(ctx: AuthContext, id: string) {
  await withUser(ctx, async (tx) => {
    const [v] = await tx<{ reminder_id: string | null; ok: boolean }[]>`
      select reminder_id, public.pp_has_pet_perm(pet_id, 'edit_records') as ok from public.vaccinations where id = ${id}`;
    if (!v) throw new AppError('NOT_FOUND');
    if (!v.ok)
      throw new AppError('FORBIDDEN', 'You don’t have permission to change this pet’s records.');
    await tx`delete from public.vaccinations where id = ${id}`;
    if (v.reminder_id) await tx`delete from public.reminders where id = ${v.reminder_id}`;
  });
}

// ── Preventive care ─────────────────────────────────────────────────────────
type PrevRow = {
  id: string;
  household_id: string;
  pet_id: string;
  pet_name: string;
  timezone: string;
  care_type: PreventiveDto['careType'];
  title: string;
  product_name: string | null;
  rrule: string | null;
  next_due_on: string | null;
  local_time: string;
  last_completed_on: string | null;
  reminder_id: string | null;
  attachment_document_id: string | null;
  notes: string | null;
  active: boolean;
  lead: number[] | null;
  can_edit: boolean;
};
const PREV = (tx: Tx) => tx`
  select c.*, p.name as pet_name, h.timezone, r.lead_minutes as lead, public.pp_has_pet_perm(c.pet_id, 'edit_records') as can_edit
    from public.preventive_care c join public.pets p on p.id = c.pet_id join public.households h on h.id = c.household_id
    left join public.reminders r on r.id = c.reminder_id`;

/** The next date that hasn't been done yet (after the last completion). */
function nextOpenDue(
  c: PrevRow,
  history: { scheduledFor: string; status: OccurrenceStatus }[],
): string | null {
  if (!c.next_due_on) return null;
  const rule = parseRRule(c.rrule);
  if (!rule)
    return c.last_completed_on && c.last_completed_on >= c.next_due_on ? null : c.next_due_on;
  const done = new Set(
    history
      .filter((h) => h.status === 'completed' || h.status === 'skipped')
      .map((h) => localParts(new Date(h.scheduledFor), c.timezone).date),
  );
  const today = todayIn(c.timezone, now());
  // The most recent due date that has passed without being done is "overdue"; otherwise the next one.
  let open: string | null = null;
  let d: string | null = c.next_due_on;
  for (let i = 0; d && i < 5000; i++) {
    if (d > today) return open ?? d;
    open = done.has(d) ? null : d;
    d = advance(d, rule);
  }
  return open;
}
function advance(d: string, rule: ReturnType<typeof parseRRule>): string | null {
  if (!rule) return null;
  const n = rule.interval;
  const [y, m, day] = d.split('-').map(Number) as [number, number, number];
  let next: string;
  if (rule.freq === 'daily') next = addDays(d, n);
  else if (rule.freq === 'weekly') next = addDays(d, 7 * n);
  else if (rule.freq === 'monthly') {
    const t = new Date(Date.UTC(y, m - 1 + n, 1));
    const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
    next = `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(Math.min(day, last)).padStart(2, '0')}`;
  } else
    next = `${y + n}-${String(m).padStart(2, '0')}-${String(Math.min(day, m === 2 && day === 29 ? 28 : day)).padStart(2, '0')}`;
  return rule.until && next > rule.until ? null : next;
}

async function prevDto(tx: Tx, c: PrevRow): Promise<PreventiveDto> {
  const hist = c.reminder_id
    ? await tx<
        { id: string; scheduled_for: Date; status: OccurrenceStatus; completed_at: Date | null }[]
      >`
        select id, scheduled_for, status, completed_at from public.reminder_occurrences
         where reminder_id = ${c.reminder_id} and (status in ('completed', 'skipped') or scheduled_for <= ${now()})
         order by scheduled_for desc limit 50`
    : [];
  const history = hist.map((h) => ({
    occurrenceId: h.id,
    scheduledFor: new Date(h.scheduled_for).toISOString(),
    status: h.status,
    completedAt: h.completed_at ? new Date(h.completed_at).toISOString() : null,
  }));
  const next = c.active ? nextOpenDue(c, history) : null;
  return {
    id: c.id,
    petId: c.pet_id,
    petName: c.pet_name,
    careType: c.care_type,
    title: c.title,
    productName: c.product_name,
    rrule: c.rrule,
    recurrenceText: describeRecurrence(parseRRule(c.rrule), c.next_due_on ?? undefined),
    nextDueOn: next,
    time: String(c.local_time).slice(0, 5),
    lastCompletedOn: c.last_completed_on,
    leadMinutes: c.lead ?? [0],
    notes: c.notes,
    attachmentDocumentId: c.attachment_document_id,
    active: c.active,
    reminderId: c.reminder_id,
    dueStatus: c.active ? dueStatus(next, todayIn(c.timezone, now())) : 'none',
    history,
    canEdit: c.can_edit,
  };
}

export async function listPreventive(ctx: AuthContext, petId?: string): Promise<PreventiveDto[]> {
  return withUser(ctx, async (tx) => {
    const rows = await tx<
      PrevRow[]
    >`${PREV(tx)} where true ${petId ? tx`and c.pet_id = ${petId}` : tx``} order by c.active desc, c.next_due_on nulls last`;
    return Promise.all(rows.map((r) => prevDto(tx, r)));
  });
}

export async function getPreventive(ctx: AuthContext, id: string): Promise<PreventiveDto> {
  return withUser(ctx, async (tx) => {
    const [c] = await tx<PrevRow[]>`${PREV(tx)} where c.id = ${id}`;
    if (!c) throw new AppError('NOT_FOUND', 'We couldn’t find that care item.');
    return prevDto(tx, c);
  });
}

async function syncPreventiveReminder(tx: Tx, c: PrevRow, leadMinutes: number[]) {
  if (!c.active || !c.next_due_on) {
    if (c.reminder_id)
      await tx`update public.reminders set active = false where id = ${c.reminder_id}`;
    return c.reminder_id;
  }
  const id = await saveReminder(tx, c.reminder_id, {
    householdId: c.household_id,
    petId: c.pet_id,
    sourceType: 'preventive_care',
    sourceId: c.id,
    category: 'preventive_care',
    title: `${c.title} for ${c.pet_name}`,
    body: c.product_name,
    rrule: c.rrule,
    times: [String(c.local_time).slice(0, 5)],
    startDate: c.next_due_on,
    timezone: c.timezone,
    leadMinutes,
  });
  if (id !== c.reminder_id)
    await tx`update public.preventive_care set reminder_id = ${id} where id = ${c.id}`;
  return id;
}

export async function createPreventive(
  ctx: AuthContext,
  input: z.output<typeof preventiveCreateSchema>,
): Promise<PreventiveDto> {
  const { id, reminder } = await withUser(ctx, async (tx) => {
    const pet = await petInfo(tx, input.petId);
    const id = crypto.randomUUID();
    await tx`insert into public.preventive_care ${tx({
      id,
      household_id: pet.household_id,
      pet_id: input.petId,
      care_type: input.careType,
      title: input.title,
      product_name: input.productName ?? null,
      rrule: input.recurrence ? toRRule(input.recurrence) : null,
      next_due_on: input.nextDueOn,
      local_time: input.time,
      notes: input.notes ?? null,
      attachment_document_id: input.attachmentDocumentId ?? null,
      active: input.active,
    })}`;
    const [c] = await tx<PrevRow[]>`${PREV(tx)} where c.id = ${id}`;
    return { id, reminder: await syncPreventiveReminder(tx, c!, input.leadMinutes) };
  });
  if (reminder) await materializeReminders({ reminderIds: [reminder] });
  return getPreventive(ctx, id);
}

export async function updatePreventive(
  ctx: AuthContext,
  id: string,
  input: z.output<typeof preventiveUpdateSchema>,
): Promise<PreventiveDto> {
  const reminder = await withUser(ctx, async (tx) => {
    const [before] = await tx<PrevRow[]>`${PREV(tx)} where c.id = ${id}`;
    if (!before) throw new AppError('NOT_FOUND', 'We couldn’t find that care item.');
    if (!before.can_edit)
      throw new AppError('FORBIDDEN', 'You don’t have permission to change this pet’s records.');
    const cols: Record<string, unknown> = {};
    if (input.careType !== undefined) cols.care_type = input.careType;
    if (input.title !== undefined) cols.title = input.title;
    if (input.productName !== undefined) cols.product_name = input.productName;
    if (input.recurrence !== undefined)
      cols.rrule = input.recurrence ? toRRule(input.recurrence) : null;
    if (input.nextDueOn !== undefined) cols.next_due_on = input.nextDueOn;
    if (input.time !== undefined) cols.local_time = input.time;
    if (input.notes !== undefined) cols.notes = input.notes;
    if (input.attachmentDocumentId !== undefined)
      cols.attachment_document_id = input.attachmentDocumentId;
    if (input.active !== undefined) cols.active = input.active;
    if (Object.keys(cols).length)
      await tx`update public.preventive_care set ${tx(cols)} where id = ${id}`;
    const [c] = await tx<PrevRow[]>`${PREV(tx)} where c.id = ${id}`;
    return syncPreventiveReminder(tx, c!, input.leadMinutes ?? before.lead ?? [0]);
  });
  if (reminder) await materializeReminders({ reminderIds: [reminder] });
  return getPreventive(ctx, id);
}

export async function deletePreventive(ctx: AuthContext, id: string) {
  await withUser(ctx, async (tx) => {
    const [c] = await tx<{ reminder_id: string | null; ok: boolean }[]>`
      select reminder_id, public.pp_has_pet_perm(pet_id, 'edit_records') as ok from public.preventive_care where id = ${id}`;
    if (!c) throw new AppError('NOT_FOUND');
    if (!c.ok)
      throw new AppError('FORBIDDEN', 'You don’t have permission to change this pet’s records.');
    await tx`delete from public.preventive_care where id = ${id}`;
    if (c.reminder_id) await tx`delete from public.reminders where id = ${c.reminder_id}`;
  });
}

// ── Appointments ────────────────────────────────────────────────────────────
type ApptRow = {
  id: string;
  household_id: string;
  pet_id: string;
  pet_name: string;
  kind: AppointmentDto['kind'];
  title: string;
  starts_at: Date;
  ends_at: Date | null;
  timezone: string;
  provider_contact_id: string | null;
  provider_name: string | null;
  location: string | null;
  reason: string | null;
  notes: string | null;
  status: AppointmentDto['status'];
  reminder_id: string | null;
  lead: number[] | null;
  can_edit: boolean;
};
const APPT = (tx: Tx) => tx`
  select a.*, p.name as pet_name, c.name as provider_name, r.lead_minutes as lead,
         public.pp_has_pet_perm(a.pet_id, 'edit_records') as can_edit
    from public.appointments a join public.pets p on p.id = a.pet_id
    left join public.contacts c on c.id = a.provider_contact_id
    left join public.reminders r on r.id = a.reminder_id`;
export const apptDto = (a: ApptRow): AppointmentDto => {
  const local = localParts(new Date(a.starts_at), a.timezone);
  return {
    id: a.id,
    petId: a.pet_id,
    petName: a.pet_name,
    kind: a.kind,
    title: a.title,
    startsAt: new Date(a.starts_at).toISOString(),
    endsAt: a.ends_at ? new Date(a.ends_at).toISOString() : null,
    timezone: a.timezone,
    localDate: local.date,
    localTime: local.time,
    providerContactId: a.provider_contact_id,
    providerName: a.provider_name,
    location: a.location,
    reason: a.reason,
    notes: a.notes,
    status: a.status,
    leadMinutes: a.lead ?? [],
    canEdit: a.can_edit,
  };
};

async function syncAppointmentReminder(tx: Tx, a: ApptRow, leadMinutes: number[]) {
  const id = await saveReminder(tx, a.reminder_id, {
    householdId: a.household_id,
    petId: a.pet_id,
    sourceType: 'appointment',
    sourceId: a.id,
    category: 'appointment',
    title: `${a.title} — ${a.pet_name}`,
    body: [a.provider_name, a.location].filter(Boolean).join(', ') || null,
    rrule: null,
    times: [],
    startDate: localParts(new Date(a.starts_at), a.timezone).date,
    dtstart: new Date(a.starts_at),
    timezone: a.timezone,
    leadMinutes: leadMinutes.length ? leadMinutes : [0],
    active: a.status === 'scheduled',
  });
  if (id !== a.reminder_id)
    await tx`update public.appointments set reminder_id = ${id} where id = ${a.id}`;
  return id;
}

export async function listAppointments(
  ctx: AuthContext,
  opts: { petId?: string; upcoming?: boolean } = {},
): Promise<AppointmentDto[]> {
  return withUser(ctx, async (tx) =>
    (
      await tx<
        ApptRow[]
      >`${APPT(tx)} where true ${opts.petId ? tx`and a.pet_id = ${opts.petId}` : tx``}
        ${opts.upcoming ? tx`and a.starts_at >= ${new Date(now().getTime() - 6 * 3_600_000)} and a.status = 'scheduled' order by a.starts_at` : tx`order by a.starts_at desc`}
        limit 200`
    ).map(apptDto),
  );
}

export async function getAppointment(ctx: AuthContext, id: string): Promise<AppointmentDto> {
  return withUser(ctx, async (tx) => {
    const [a] = await tx<ApptRow[]>`${APPT(tx)} where a.id = ${id}`;
    if (!a) throw new AppError('NOT_FOUND', 'We couldn’t find that appointment.');
    return apptDto(a);
  });
}

export async function createAppointment(
  ctx: AuthContext,
  input: z.output<typeof appointmentCreateSchema>,
): Promise<AppointmentDto> {
  const { id, reminder } = await withUser(ctx, async (tx) => {
    const pet = await petInfo(tx, input.petId);
    const start = zonedTimeToUtc(input.date, input.startTime, pet.timezone);
    const id = crypto.randomUUID();
    await tx`insert into public.appointments ${tx({
      id,
      household_id: pet.household_id,
      pet_id: input.petId,
      kind: input.kind,
      title: input.title,
      starts_at: start,
      ends_at: new Date(start.getTime() + input.durationMinutes * 60_000),
      timezone: pet.timezone,
      provider_contact_id: input.providerContactId ?? null,
      location: input.location ?? null,
      reason: input.reason ?? null,
      notes: input.notes ?? null,
    })}`;
    const [a] = await tx<ApptRow[]>`${APPT(tx)} where a.id = ${id}`;
    return { id, reminder: await syncAppointmentReminder(tx, a!, input.leadMinutes) };
  });
  await materializeReminders({ reminderIds: [reminder] });
  return getAppointment(ctx, id);
}

export async function updateAppointment(
  ctx: AuthContext,
  id: string,
  input: z.output<typeof appointmentUpdateSchema>,
): Promise<AppointmentDto> {
  const reminder = await withUser(ctx, async (tx) => {
    const [before] = await tx<ApptRow[]>`${APPT(tx)} where a.id = ${id}`;
    if (!before) throw new AppError('NOT_FOUND', 'We couldn’t find that appointment.');
    if (!before.can_edit)
      throw new AppError('FORBIDDEN', 'You don’t have permission to change this appointment.');
    const local = localParts(new Date(before.starts_at), before.timezone);
    const cols: Record<string, unknown> = {};
    for (const [k, c] of [
      ['kind', 'kind'],
      ['title', 'title'],
      ['providerContactId', 'provider_contact_id'],
      ['location', 'location'],
      ['reason', 'reason'],
      ['notes', 'notes'],
      ['status', 'status'],
    ] as const)
      if (input[k] !== undefined) cols[c] = input[k];
    if (
      input.date !== undefined ||
      input.startTime !== undefined ||
      input.durationMinutes !== undefined
    ) {
      const start = zonedTimeToUtc(
        input.date ?? local.date,
        input.startTime ?? local.time,
        before.timezone,
      );
      const dur =
        input.durationMinutes ??
        (before.ends_at
          ? (new Date(before.ends_at).getTime() - new Date(before.starts_at).getTime()) / 60_000
          : 60);
      cols.starts_at = start;
      cols.ends_at = new Date(start.getTime() + dur * 60_000);
    }
    if (Object.keys(cols).length)
      await tx`update public.appointments set ${tx(cols)} where id = ${id}`;
    const [a] = await tx<ApptRow[]>`${APPT(tx)} where a.id = ${id}`;
    return syncAppointmentReminder(tx, a!, input.leadMinutes ?? before.lead ?? [0]);
  });
  await materializeReminders({ reminderIds: [reminder] });
  return getAppointment(ctx, id);
}

export async function deleteAppointment(ctx: AuthContext, id: string) {
  await withUser(ctx, async (tx) => {
    const [a] = await tx<{ reminder_id: string | null; ok: boolean }[]>`
      select reminder_id, public.pp_has_pet_perm(pet_id, 'edit_records') as ok from public.appointments where id = ${id}`;
    if (!a) throw new AppError('NOT_FOUND');
    if (!a.ok)
      throw new AppError('FORBIDDEN', 'You don’t have permission to change this appointment.');
    await tx`delete from public.appointments where id = ${id}`;
    if (a.reminder_id) await tx`delete from public.reminders where id = ${a.reminder_id}`;
  });
}
