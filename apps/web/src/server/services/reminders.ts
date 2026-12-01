import 'server-only';
import {
  AppError,
  expandOccurrences,
  parseRRule,
  type NotificationCategory,
  type OccurrenceStatus,
} from '@pawpilot/shared';
import type { AuthContext } from '../auth';
import { now } from '../clock';
import { withService, withUser, type Tx } from '../db';

/**
 * The one reminder engine behind medications, preventive care, vaccinations, appointments,
 * refills and custom events (D-053). A reminder holds the schedule (local times + zone + repeat
 * rule); "occurrences" are its individual moments, created a few days ahead and kept as history.
 */

export type ReminderSource =
  | 'medication_schedule'
  | 'preventive_care'
  | 'appointment'
  | 'calendar_event'
  | 'vaccination_due'
  | 'refill'
  | 'custom'
  | 'care_task'
  | 'insurance_renewal'
  | 'assistance_followup'
  | 'checklist_item';

export interface ReminderSpec {
  householdId: string;
  petId: string | null;
  sourceType: ReminderSource;
  sourceId: string | null;
  category: NotificationCategory;
  title: string;
  body?: string | null;
  rrule: string | null;
  times: string[];
  startDate: string;
  untilDate?: string | null;
  dtstart?: Date | null;
  timezone: string;
  leadMinutes: number[];
  active?: boolean;
  exdates?: string[];
  /** Only these people are reminded (empty = everyone who can see the pet). */
  recipients?: string[];
}

export type ReminderRow = {
  id: string;
  household_id: string;
  pet_id: string | null;
  source_type: ReminderSource;
  source_id: string | null;
  category: NotificationCategory;
  title: string;
  body: string | null;
  rrule: string | null;
  times_of_day: string[] | string;
  start_date: string;
  until_date: string | null;
  dtstart: Date | null;
  timezone: string;
  lead_minutes: number[];
  recipients: string[];
  exdates: Date[] | string[];
  active: boolean;
  materialized_until: Date | null;
};

/** postgres.js returns time[] as text like {08:00:00,20:00:00} in some setups. */
export function timesOf(r: Pick<ReminderRow, 'times_of_day'>): string[] {
  const raw = r.times_of_day;
  const list = Array.isArray(raw)
    ? raw
    : String(raw ?? '')
        .replace(/[{}"]/g, '')
        .split(',')
        .filter(Boolean);
  return list.map((t) => t.slice(0, 5));
}
function exdatesOf(r: Pick<ReminderRow, 'exdates'>): string[] {
  const raw = r.exdates as unknown;
  const list = Array.isArray(raw)
    ? raw
    : String(raw ?? '')
        .replace(/[{}"]/g, '')
        .split(',')
        .filter(Boolean);
  return list.map((d) => new Date(d as string).toISOString());
}

export async function saveReminder(tx: Tx, id: string | null, s: ReminderSpec): Promise<string> {
  const cols = {
    household_id: s.householdId,
    pet_id: s.petId,
    source_type: s.sourceType,
    source_id: s.sourceId,
    category: s.category,
    title: s.title.slice(0, 200),
    body: s.body?.slice(0, 500) ?? null,
    rrule: s.dtstart ? null : s.rrule,
    times_of_day: s.dtstart ? [] : s.times,
    start_date: s.startDate,
    until_date: s.untilDate ?? null,
    dtstart: s.dtstart ?? null,
    timezone: s.timezone,
    lead_minutes: s.leadMinutes.length ? s.leadMinutes : [0],
    exdates: s.exdates ?? [],
    active: s.active ?? true,
    recipients: s.recipients ?? [],
  };
  if (id) {
    const { household_id: _h, ...rest } = cols;
    void _h;
    const r = await tx`update public.reminders set ${tx(rest)} where id = ${id} returning id`;
    if (r.length) return id;
  }
  const newId = crypto.randomUUID();
  await tx`insert into public.reminders ${tx({ id: newId, ...cols })}`;
  // Onboarding: "Set up basic reminders" is done once the person has made their first one.
  await tx`update public.profiles set onboarding_state = onboarding_state || '{"set_reminders":"done"}'::jsonb
            where id = (select auth.uid()) and not (onboarding_state ? 'set_reminders')`;
  return newId;
}

/** Every moment of a reminder between two instants. */
export function reminderMoments(r: ReminderRow, from: Date, to: Date): Date[] {
  const ex = new Set(exdatesOf(r));
  if (r.dtstart) {
    const at = new Date(r.dtstart);
    return at >= from && at <= to && !ex.has(at.toISOString()) ? [at] : [];
  }
  const rule = parseRRule(r.rrule);
  return expandOccurrences({
    startDate: r.start_date,
    times: timesOf(r),
    timezone: r.timezone,
    rule: rule ? { ...rule, until: r.until_date ?? rule.until } : null,
    from,
    to,
    exclude: ex,
  })
    .filter((o) => !r.until_date || o.date <= r.until_date)
    .map((o) => o.at);
}

const HOUR = 3_600_000;

/** Create occurrences ahead of time (far enough for the earliest "remind me before"). */
export async function materializeReminders(opts: { reminderIds?: string[] } = {}): Promise<number> {
  const t = now();
  const rows = await withService(
    (tx) => tx<ReminderRow[]>`
      select * from public.reminders
       where active
         ${opts.reminderIds ? tx`and id = any(${opts.reminderIds})` : tx`and (materialized_until is null or materialized_until < ${new Date(t.getTime() + 2 * 24 * HOUR)})`}
       limit 500`,
  );
  let created = 0;
  for (const r of rows) {
    const maxLead = Math.max(0, ...r.lead_minutes);
    const horizon = new Date(
      t.getTime() + Math.max(3 * 24 * HOUR, (maxLead + 3 * 24 * 60) * 60_000),
    );
    const from = new Date(t.getTime() - 24 * HOUR);
    const moments = reminderMoments(r, from, horizon);
    await withService(async (tx) => {
      for (const at of moments) {
        const res = await tx`
          insert into public.reminder_occurrences (household_id, reminder_id, pet_id, scheduled_for, created_at)
          values (${r.household_id}, ${r.id}, ${r.pet_id}, ${at}, ${t})
          on conflict (reminder_id, scheduled_for) do nothing`;
        created += res.count;
      }
      await tx`update public.reminders set materialized_until = ${horizon} where id = ${r.id}`;
    });
  }
  return created;
}

export type OccurrenceRow = {
  id: string;
  household_id: string;
  reminder_id: string;
  pet_id: string | null;
  scheduled_for: Date;
  status: OccurrenceStatus;
  snoozed_until: Date | null;
  snooze_count: number;
};

/** Find (or create) the occurrence at that exact moment — only if the schedule really has one. */
export async function occurrenceAt(r: ReminderRow, at: Date): Promise<OccurrenceRow> {
  const exact = reminderMoments(
    r,
    new Date(at.getTime() - 60_000),
    new Date(at.getTime() + 60_000),
  ).find((m) => m.getTime() === at.getTime());
  const [existing] = await withService(
    (tx) =>
      tx<
        OccurrenceRow[]
      >`select * from public.reminder_occurrences where reminder_id = ${r.id} and scheduled_for = ${at}`,
  );
  if (existing) return existing;
  if (!exact) throw new AppError('NOT_FOUND', 'That reminder isn’t scheduled at that time.');
  const [o] = await withService(
    (tx) => tx<OccurrenceRow[]>`
      insert into public.reminder_occurrences (household_id, reminder_id, pet_id, scheduled_for, created_at)
      values (${r.household_id}, ${r.id}, ${r.pet_id}, ${at}, ${now()})
      on conflict (reminder_id, scheduled_for) do update set updated_at = now()
      returning *`,
  );
  return o!;
}

/** Load a reminder the person can see, with what they may do to it. */
export async function visibleReminder(ctx: AuthContext, id: string) {
  const [r] = await withUser(
    ctx,
    (tx) => tx<(ReminderRow & { can_complete: boolean; can_edit: boolean })[]>`
      select r.*, public.pp_can_household_item(r.household_id, r.pet_id, 'complete_tasks') as can_complete,
             public.pp_can_household_item(r.household_id, r.pet_id, 'edit_records') as can_edit
        from public.reminders r where r.id = ${id}`,
  );
  if (!r) throw new AppError('NOT_FOUND', 'We couldn’t find that reminder.');
  return r;
}

export type OccurrenceAction = 'complete' | 'skip' | 'snooze' | 'reopen';

/**
 * Mark a reminder occurrence done / skipped / snoozed / reopened. Medication doses also write
 * an administration log (given/skipped) — the log is the record; the occurrence is just the reminder.
 */
export async function actOnOccurrence(
  ctx: AuthContext,
  input: {
    reminderId: string;
    scheduledFor: string;
    action: OccurrenceAction;
    snoozeMinutes?: number;
    note?: string | null;
  },
): Promise<{ occurrenceId: string; status: OccurrenceStatus }> {
  const r = await visibleReminder(ctx, input.reminderId);
  if (!r.can_complete)
    throw new AppError('FORBIDDEN', 'You don’t have permission to update this reminder.');
  const at = new Date(input.scheduledFor);
  if (Number.isNaN(at.getTime())) throw new AppError('VALIDATION_FAILED', 'Unknown time.');
  const occ = await occurrenceAt(r, at);
  const t = now();

  if (
    r.source_type === 'medication_schedule' &&
    (input.action === 'complete' || input.action === 'skip' || input.action === 'reopen')
  ) {
    await withUser(ctx, async (tx) => {
      const [med] = await tx<{ id: string; pet_id: string; household_id: string }[]>`
        select id, pet_id, household_id from public.medications where id = ${r.source_id}`;
      if (!med) throw new AppError('NOT_FOUND', 'That medication no longer exists.');
      if (input.action === 'reopen') {
        const del =
          await tx`delete from public.medication_logs where occurrence_id = ${occ.id} returning id`;
        if (!del.length)
          throw new AppError(
            'FORBIDDEN',
            'Only the person who logged this dose, or someone who can edit records, can undo it.',
          );
      } else {
        await tx`
          insert into public.medication_logs (household_id, pet_id, medication_id, occurrence_id, status, administered_at, note, logged_by)
          values (${med.household_id}, ${med.pet_id}, ${med.id}, ${occ.id}, ${input.action === 'complete' ? 'given' : 'skipped'},
                  ${input.action === 'complete' ? t : at}, ${input.note ?? null}, ${ctx.userId})`;
      }
    }).catch((e) => {
      if ((e as { code?: string }).code === '23505')
        throw new AppError('CONFLICT', 'This dose was already logged.');
      throw e;
    });
  }

  if (
    r.source_type === 'care_task' &&
    (input.action === 'complete' || input.action === 'skip' || input.action === 'reopen')
  ) {
    await withUser(ctx, async (tx) => {
      const [task] = await tx<
        { id: string; household_id: string; requires_photo_proof: boolean }[]
      >`
        select id, household_id, requires_photo_proof from public.care_tasks where id = ${r.source_id}`;
      if (!task) throw new AppError('NOT_FOUND', 'That task no longer exists.');
      if (input.action === 'reopen') {
        const del =
          await tx`delete from public.task_completions where occurrence_id = ${occ.id} returning id`;
        if (!del.length)
          throw new AppError(
            'FORBIDDEN',
            'Only the person who completed this, or a family member, can undo it.',
          );
      } else {
        await tx`
          insert into public.task_completions (household_id, care_task_id, occurrence_id, status, completed_at, note, completed_by)
          values (${task.household_id}, ${task.id}, ${occ.id}, ${input.action === 'complete' ? 'completed' : 'skipped'},
                  ${t}, ${input.note ?? null}, ${ctx.userId})`;
      }
    }).catch((e) => {
      if ((e as { code?: string }).code === '23505')
        throw new AppError('CONFLICT', 'This task was already marked.');
      throw e;
    });
  }

  const status: OccurrenceStatus =
    input.action === 'complete'
      ? 'completed'
      : input.action === 'skip'
        ? 'skipped'
        : input.action === 'reopen'
          ? occ.scheduled_for <= t
            ? 'notified'
            : 'scheduled'
          : 'scheduled';
  await withService(async (tx) => {
    if (input.action === 'snooze') {
      const minutes = Math.min(Math.max(input.snoozeMinutes ?? 15, 5), 24 * 60);
      await tx`update public.reminder_occurrences
                  set status = 'scheduled', snoozed_until = ${new Date(t.getTime() + minutes * 60_000)},
                      snooze_count = snooze_count + 1
                where id = ${occ.id}`;
    } else if (input.action === 'reopen') {
      await tx`update public.reminder_occurrences
                  set status = ${status}, completed_at = null, completed_by = null, unanswered_at = null
                where id = ${occ.id}`;
    } else {
      await tx`update public.reminder_occurrences
                  set status = ${status}, completed_at = ${t}, completed_by = ${ctx.userId},
                      acknowledged_at = coalesce(acknowledged_at, ${t}), acknowledged_by = coalesce(acknowledged_by, ${ctx.userId}),
                      note = coalesce(${input.note ?? null}, note)
                where id = ${occ.id}`;
    }
    // Preventive care: remember when it was last done.
    if (r.source_type === 'preventive_care' && input.action === 'complete') {
      await tx`update public.preventive_care
                  set last_completed_on = greatest(coalesce(last_completed_on, '1900-01-01'), (${at} at time zone ${r.timezone})::date)
                where id = ${r.source_id}`;
    }
    // Reading/answering a reminder clears its alerts for this occurrence.
    if (input.action !== 'snooze' && input.action !== 'reopen')
      await tx`update public.notifications set read_at = coalesce(read_at, now()) where occurrence_id = ${occ.id}`;
  });
  return { occurrenceId: occ.id, status };
}
