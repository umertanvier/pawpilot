import 'server-only';
import {
  AppError,
  addDays,
  describeRecurrence,
  localParts,
  parseRRule,
  toRRule,
  todayIn,
  zonedTimeToUtc,
  type CalendarEventDto,
  type CalendarItemDto,
  type CalendarItemKind,
  type EditScope,
  type OccurrenceStatus,
} from '@pawpilot/shared';
import type { z } from 'zod';
import type {
  calendarEventCreateSchema,
  calendarEventUpdateSchema,
  calendarQuerySchema,
} from '@pawpilot/shared';
import type { AuthContext } from '../auth';
import { now } from '../clock';
import { withUser, type Tx } from '../db';
import {
  materializeReminders,
  reminderMoments,
  saveReminder,
  timesOf,
  type ReminderRow,
} from './reminders';

/**
 * The shared care calendar (Module 11): appointments, medication doses, vaccinations due,
 * preventive care, refills and your own events — expanded from their schedules for any range,
 * so the calendar is correct even months ahead and across daylight-saving changes.
 */

// ── Custom events (with this / following / all edits) ───────────────────────
type EventRow = {
  id: string;
  household_id: string;
  pet_id: string | null;
  event_type: CalendarEventDto['eventType'] | 'sitter_assignment';
  title: string;
  description: string | null;
  start_date: string;
  local_time: string | null;
  duration_minutes: number | null;
  timezone: string;
  rrule: string | null;
  exdates: Date[] | string[];
  parent_event_id: string | null;
  recurrence_id: Date | null;
  status: CalendarEventDto['status'];
  reminder_id: string | null;
  lead: number[] | null;
  can_edit: boolean;
};
const EVT = (tx: Tx) => tx`
  select e.*, r.lead_minutes as lead, public.pp_can_household_item(e.household_id, e.pet_id, 'edit_records') as can_edit
    from public.calendar_events e left join public.reminders r on r.id = e.reminder_id`;
const evtDto = (e: EventRow): CalendarEventDto => ({
  id: e.id,
  petId: e.pet_id,
  eventType: e.event_type === 'sitter_assignment' ? 'custom' : e.event_type,
  title: e.title,
  description: e.description,
  date: e.start_date,
  time: e.local_time ? String(e.local_time).slice(0, 5) : null,
  durationMinutes: e.duration_minutes,
  timezone: e.timezone,
  rrule: e.rrule,
  recurrenceText: describeRecurrence(parseRRule(e.rrule), e.start_date),
  leadMinutes: e.lead ?? [0],
  status: e.status,
  canEdit: e.can_edit,
});
const exList = (e: Pick<EventRow, 'exdates'>) =>
  (Array.isArray(e.exdates)
    ? e.exdates
    : String(e.exdates ?? '')
        .replace(/[{}"]/g, '')
        .split(',')
        .filter(Boolean)
  ).map((d) => new Date(d as string).toISOString());

async function household(tx: Tx, ctx: AuthContext, petId: string | null | undefined) {
  if (petId) {
    const [p] = await tx<{ household_id: string; timezone: string }[]>`
      select p.household_id, h.timezone from public.pets p join public.households h on h.id = p.household_id where p.id = ${petId}`;
    if (!p)
      throw new AppError('VALIDATION_FAILED', undefined, {
        fields: { petId: 'Please choose one of your pets.' },
      });
    return p;
  }
  const [h] = await tx<{ household_id: string; timezone: string }[]>`
    select m.household_id, h.timezone from public.household_members m join public.households h on h.id = m.household_id
     where m.user_id = ${ctx.userId} and m.status = 'active' order by (m.role = 'owner') desc limit 1`;
  if (!h) throw new AppError('FORBIDDEN', 'Set up your household first.');
  return h;
}

async function syncEventReminder(tx: Tx, e: EventRow, lead: number[]) {
  const petName = e.pet_id
    ? (await tx<{ name: string }[]>`select name from public.pets where id = ${e.pet_id}`)[0]?.name
    : null;
  const id = await saveReminder(tx, e.reminder_id, {
    householdId: e.household_id,
    petId: e.pet_id,
    sourceType: 'calendar_event',
    sourceId: e.id,
    category: e.event_type === 'grooming' ? 'preventive_care' : 'appointment',
    title: petName ? `${e.title} — ${petName}` : e.title,
    body: e.description,
    rrule: e.rrule,
    times: [e.local_time ? String(e.local_time).slice(0, 5) : '09:00'],
    startDate: e.start_date,
    untilDate: parseRRule(e.rrule)?.until ?? null,
    timezone: e.timezone,
    leadMinutes: lead,
    exdates: exList(e),
    active: e.status === 'scheduled',
  });
  if (id !== e.reminder_id)
    await tx`update public.calendar_events set reminder_id = ${id} where id = ${e.id}`;
  return id;
}

export async function getEvent(ctx: AuthContext, id: string): Promise<CalendarEventDto> {
  return withUser(ctx, async (tx) => {
    const [e] = await tx<EventRow[]>`${EVT(tx)} where e.id = ${id}`;
    if (!e) throw new AppError('NOT_FOUND', 'We couldn’t find that event.');
    return evtDto(e);
  });
}

export async function createEvent(
  ctx: AuthContext,
  input: z.output<typeof calendarEventCreateSchema>,
  parent?: { id: string; recurrenceId: Date | null },
): Promise<CalendarEventDto> {
  const { id, reminder } = await withUser(ctx, async (tx) => {
    const h = await household(tx, ctx, input.petId);
    const [ok] = await tx<
      { ok: boolean }[]
    >`select public.pp_can_household_item(${h.household_id}, ${input.petId ?? null}, 'edit_records') as ok`;
    if (!ok?.ok) throw new AppError('FORBIDDEN', 'You don’t have permission to add events here.');
    const id = crypto.randomUUID();
    await tx`insert into public.calendar_events ${tx({
      id,
      household_id: h.household_id,
      pet_id: input.petId ?? null,
      event_type: input.eventType,
      title: input.title,
      description: input.description ?? null,
      start_date: input.date,
      local_time: input.time ?? null,
      duration_minutes: input.durationMinutes ?? null,
      timezone: h.timezone,
      rrule: input.recurrence ? toRRule(input.recurrence) : null,
      parent_event_id: parent?.id ?? null,
      recurrence_id: parent?.recurrenceId ?? null,
    })}`;
    const [e] = await tx<EventRow[]>`${EVT(tx)} where e.id = ${id}`;
    return { id, reminder: await syncEventReminder(tx, e!, input.leadMinutes) };
  });
  await materializeReminders({ reminderIds: [reminder] });
  return getEvent(ctx, id);
}

type EventPatch = Omit<z.output<typeof calendarEventUpdateSchema>, 'scope' | 'occurrence'>;

function patchCols(input: EventPatch): Record<string, unknown> {
  const cols: Record<string, unknown> = {};
  if (input.petId !== undefined) cols.pet_id = input.petId;
  if (input.eventType !== undefined) cols.event_type = input.eventType;
  if (input.title !== undefined) cols.title = input.title;
  if (input.description !== undefined) cols.description = input.description;
  if (input.date !== undefined) cols.start_date = input.date;
  if (input.time !== undefined) cols.local_time = input.time;
  if (input.durationMinutes !== undefined) cols.duration_minutes = input.durationMinutes;
  if (input.recurrence !== undefined)
    cols.rrule = input.recurrence ? toRRule(input.recurrence) : null;
  return cols;
}

/** Change one occurrence, this-and-following, or the whole series. */
export async function updateEvent(
  ctx: AuthContext,
  id: string,
  input: z.output<typeof calendarEventUpdateSchema>,
): Promise<CalendarEventDto> {
  const { scope, occurrence, ...patch } = input;
  const before = await withUser(ctx, async (tx) => {
    const [e] = await tx<EventRow[]>`${EVT(tx)} where e.id = ${id}`;
    if (!e) throw new AppError('NOT_FOUND', 'We couldn’t find that event.');
    if (!e.can_edit)
      throw new AppError('FORBIDDEN', 'You don’t have permission to change this event.');
    return e;
  });
  const recurring = Boolean(before.rrule);
  const effective: EditScope = recurring ? scope : 'all';
  if (effective !== 'all' && !occurrence)
    throw new AppError('VALIDATION_FAILED', 'Choose which occurrence to change.');
  const occ = occurrence ? new Date(occurrence) : null;
  const occLocal = occ ? localParts(occ, before.timezone) : null;
  if (
    occ &&
    !eventMoments(before, new Date(occ.getTime() - 60_000), new Date(occ.getTime() + 60_000)).some(
      (m) => m.getTime() === occ.getTime(),
    )
  )
    throw new AppError('VALIDATION_FAILED', 'That occurrence isn’t part of this event.');

  if (effective === 'all') {
    const reminder = await withUser(ctx, async (tx) => {
      const cols = patchCols(patch);
      if (Object.keys(cols).length)
        await tx`update public.calendar_events set ${tx(cols)} where id = ${id}`;
      const [e] = await tx<EventRow[]>`${EVT(tx)} where e.id = ${id}`;
      return syncEventReminder(tx, e!, patch.leadMinutes ?? before.lead ?? [0]);
    });
    await materializeReminders({ reminderIds: [reminder] });
    return getEvent(ctx, id);
  }

  const base = {
    petId: patch.petId !== undefined ? patch.petId : before.pet_id,
    eventType: (patch.eventType ?? before.event_type) as CalendarEventDto['eventType'],
    title: patch.title ?? before.title,
    description: patch.description !== undefined ? patch.description : before.description,
    time:
      patch.time !== undefined
        ? patch.time
        : before.local_time
          ? String(before.local_time).slice(0, 5)
          : null,
    durationMinutes:
      patch.durationMinutes !== undefined ? patch.durationMinutes : before.duration_minutes,
    leadMinutes: patch.leadMinutes ?? before.lead ?? [0],
  };

  if (effective === 'this') {
    // Skip this one occurrence in the series and add a one-off replacement.
    const reminder = await withUser(ctx, async (tx) => {
      await tx`update public.calendar_events set exdates = array_append(exdates, ${occ}) where id = ${id}`;
      const [e] = await tx<EventRow[]>`${EVT(tx)} where e.id = ${id}`;
      return syncEventReminder(tx, e!, before.lead ?? [0]);
    });
    await materializeReminders({ reminderIds: [reminder] });
    return createEvent(
      ctx,
      { ...base, date: patch.date ?? occLocal!.date, recurrence: null },
      { id, recurrenceId: occ },
    );
  }

  // "This and following": end the old series the day before, start a new one from here.
  const rule = parseRRule(before.rrule)!;
  const reminder = await withUser(ctx, async (tx) => {
    const until = addDays(occLocal!.date, -1);
    if (until < before.start_date)
      await tx`update public.calendar_events set status = 'cancelled' where id = ${id}`;
    else
      await tx`update public.calendar_events set rrule = ${toRRule({ ...rule, until, count: null })} where id = ${id}`;
    const [e] = await tx<EventRow[]>`${EVT(tx)} where e.id = ${id}`;
    return syncEventReminder(tx, e!, before.lead ?? [0]);
  });
  await materializeReminders({ reminderIds: [reminder] });
  const newRule = patch.recurrence !== undefined ? patch.recurrence : { ...rule, count: null };
  return createEvent(
    ctx,
    { ...base, date: patch.date ?? occLocal!.date, recurrence: newRule },
    { id, recurrenceId: occ },
  );
}

export async function cancelEvent(
  ctx: AuthContext,
  id: string,
  input: { scope: EditScope; occurrence?: string | null },
) {
  const reminder = await withUser(ctx, async (tx) => {
    const [e] = await tx<EventRow[]>`${EVT(tx)} where e.id = ${id}`;
    if (!e) throw new AppError('NOT_FOUND', 'We couldn’t find that event.');
    if (!e.can_edit)
      throw new AppError('FORBIDDEN', 'You don’t have permission to change this event.');
    const scope = e.rrule ? input.scope : 'all';
    if (scope !== 'all' && !input.occurrence)
      throw new AppError('VALIDATION_FAILED', 'Choose which occurrence to cancel.');
    const occ = input.occurrence ? new Date(input.occurrence) : null;
    if (scope === 'this')
      await tx`update public.calendar_events set exdates = array_append(exdates, ${occ}) where id = ${id}`;
    else if (scope === 'following') {
      const until = addDays(localParts(occ!, e.timezone).date, -1);
      if (until < e.start_date)
        await tx`update public.calendar_events set status = 'cancelled' where id = ${id}`;
      else
        await tx`update public.calendar_events set rrule = ${toRRule({ ...parseRRule(e.rrule)!, until, count: null })} where id = ${id}`;
    } else await tx`update public.calendar_events set status = 'cancelled' where id = ${id}`;
    const [after] = await tx<EventRow[]>`${EVT(tx)} where e.id = ${id}`;
    return syncEventReminder(tx, after!, e.lead ?? [0]);
  });
  await materializeReminders({ reminderIds: [reminder] });
}

export async function deleteEvent(ctx: AuthContext, id: string) {
  await withUser(ctx, async (tx) => {
    const [e] = await tx<{ reminder_id: string | null; ok: boolean }[]>`
      select reminder_id, public.pp_can_household_item(household_id, pet_id, 'edit_records') as ok from public.calendar_events where id = ${id}`;
    if (!e) throw new AppError('NOT_FOUND');
    if (!e.ok) throw new AppError('FORBIDDEN', 'You don’t have permission to change this event.');
    await tx`delete from public.reminders where source_type = 'calendar_event' and source_id in
               (select id from public.calendar_events where id = ${id} or parent_event_id = ${id})`;
    await tx`delete from public.calendar_events where id = ${id}`;
  });
}

function eventMoments(e: EventRow, from: Date, to: Date): Date[] {
  const rule = parseRRule(e.rrule);
  const time = e.local_time ? String(e.local_time).slice(0, 5) : '09:00'; // all-day events remind at 9 AM
  return reminderMoments(
    {
      dtstart: null,
      rrule: e.rrule,
      start_date: e.start_date,
      until_date: rule?.until ?? null,
      times_of_day: [time],
      timezone: e.timezone,
      exdates: e.exdates,
    } as unknown as ReminderRow,
    from,
    to,
  );
}

// ── The calendar ────────────────────────────────────────────────────────────
export async function getCalendar(
  ctx: AuthContext,
  q: z.output<typeof calendarQuerySchema>,
): Promise<CalendarItemDto[]> {
  const from = new Date(q.from);
  const to = new Date(q.to);
  if (!(to > from) || to.getTime() - from.getTime() > 92 * 86_400_000)
    throw new AppError('VALIDATION_FAILED', 'Please choose a range of up to three months.');
  const want = (k: CalendarItemKind) => !q.kinds?.length || q.kinds.includes(k);
  const t = now();

  return withUser(ctx, async (tx) => {
    const items: CalendarItemDto[] = [];
    const petFilter = (col: string) => (q.petId ? tx`and ${tx(col)} = ${q.petId}` : tx``);

    if (want('appointment')) {
      const rows = await tx<
        {
          id: string;
          pet_id: string;
          pet_name: string;
          kind: string;
          title: string;
          starts_at: Date;
          ends_at: Date | null;
          timezone: string;
          status: string;
          reminder_id: string | null;
          provider: string | null;
          location: string | null;
          can_edit: boolean;
        }[]
      >`
        select a.id, a.pet_id, p.name as pet_name, a.kind, a.title, a.starts_at, a.ends_at, a.timezone, a.status, a.reminder_id,
               c.name as provider, a.location, public.pp_has_pet_perm(a.pet_id, 'edit_records') as can_edit
          from public.appointments a join public.pets p on p.id = a.pet_id left join public.contacts c on c.id = a.provider_contact_id
         where a.starts_at < ${to} and coalesce(a.ends_at, a.starts_at) >= ${from} ${petFilter('a.pet_id')}`;
      for (const a of rows) {
        const lp = localParts(new Date(a.starts_at), a.timezone);
        items.push({
          key: `appointment:${a.id}`,
          kind: 'appointment',
          id: a.id,
          reminderId: a.reminder_id,
          occurrenceId: null,
          petId: a.pet_id,
          petName: a.pet_name,
          title: a.title,
          subtitle: [a.provider, a.location].filter(Boolean).join(' · ') || null,
          start: new Date(a.starts_at).toISOString(),
          end: a.ends_at ? new Date(a.ends_at).toISOString() : null,
          allDay: false,
          localDate: lp.date,
          localTime: lp.time,
          timezone: a.timezone,
          status: a.status as CalendarItemDto['status'],
          recurring: false,
          canEdit: a.can_edit,
          canComplete: a.can_edit,
        });
      }
    }

    // Reminders managed from their own page (not editable from the calendar).
    const MONEY_SOURCES = new Set(['insurance_renewal', 'assistance_followup', 'checklist_item']);
    // Everything that runs on a reminder schedule (doses, preventive care, events, refills, vaccines).
    const kinds: Record<string, CalendarItemKind> = {
      medication_schedule: 'medication',
      preventive_care: 'preventive',
      calendar_event: 'event',
      refill: 'refill',
      vaccination_due: 'vaccination',
      care_task: 'task',
      insurance_renewal: 'event',
      assistance_followup: 'event',
      checklist_item: 'event',
    };
    const sources = Object.entries(kinds)
      .filter(([, k]) => want(k))
      .map(([s]) => s);
    if (sources.length) {
      const reminders = await tx<
        (ReminderRow & {
          pet_name: string | null;
          can_edit: boolean;
          can_complete: boolean;
          extra: Record<string, unknown> | null;
        })[]
      >`
        select r.*, p.name as pet_name,
               public.pp_can_household_item(r.household_id, r.pet_id, 'edit_records') as can_edit,
               public.pp_can_household_item(r.household_id, r.pet_id, 'complete_tasks') as can_complete,
               case r.source_type
                 when 'medication_schedule' then (select jsonb_build_object('status', m.status, 'dose', m.dosage_text, 'title', m.name) from public.medications m where m.id = r.source_id)
                 when 'refill' then (select jsonb_build_object('title', 'Refill ' || m.name) from public.medications m where m.id = r.source_id)
                 when 'calendar_event' then (select jsonb_build_object('status', e.status, 'allDay', e.local_time is null, 'duration', e.duration_minutes, 'description', e.description, 'title', e.title) from public.calendar_events e where e.id = r.source_id)
                 when 'preventive_care' then (select jsonb_build_object('product', c.product_name, 'active', c.active, 'title', c.title) from public.preventive_care c where c.id = r.source_id)
                 when 'vaccination_due' then (select jsonb_build_object('title', v.vaccine_name || ' due') from public.vaccinations v where v.id = r.source_id)
                 when 'care_task' then (select jsonb_build_object('title', ct.title, 'active', ct.active, 'allDay', ct.local_time is null, 'description', ct.instructions,
                                          'assignees', (select string_agg(coalesce(nullif(mp.display_name, ''), mp.full_name), ', ')
                                                          from public.task_assignments ta join public.household_members hm on hm.id = ta.member_id
                                                          left join public.member_profiles mp on mp.id = hm.user_id where ta.care_task_id = ct.id))
                                         from public.care_tasks ct where ct.id = r.source_id)
                 when 'insurance_renewal' then (select jsonb_build_object('title', 'Insurance renews: ' || ip.insurer_name, 'allDay', true, 'status', 'scheduled')
                                                  from public.insurance_policies ip where ip.id = r.source_id)
                 when 'assistance_followup' then (select jsonb_build_object('title', 'Follow up: ' || (a.program_snapshot ->> 'name'), 'allDay', true, 'status', 'scheduled')
                                                    from public.assistance_applications a where a.id = r.source_id)
                 when 'checklist_item' then jsonb_build_object('title', 'Checklist: ' || r.title, 'allDay', false, 'status', 'scheduled')
               end as extra
          from public.reminders r left join public.pets p on p.id = r.pet_id
         where r.source_type = any(${sources}) ${petFilter('r.pet_id')}`;
      // Cancelled events disappear; stopped medications keep their past doses (history).
      const visible = reminders.filter(
        (r) => r.source_type !== 'calendar_event' || r.extra?.status !== 'cancelled',
      );
      const ids = visible.map((r) => r.id);
      const occ = ids.length
        ? await tx<
            { id: string; reminder_id: string; scheduled_for: Date; status: OccurrenceStatus }[]
          >`
            select id, reminder_id, scheduled_for, status from public.reminder_occurrences
             where reminder_id = any(${ids}) and scheduled_for between ${from} and ${to}`
        : [];
      const occMap = new Map(
        occ.map((o) => [`${o.reminder_id}:${new Date(o.scheduled_for).toISOString()}`, o]),
      );
      for (const r of visible) {
        const kind = kinds[r.source_type]!;
        // Inactive reminders still show their history (what was done) but no future items.
        const moments = reminderMoments(
          r,
          from,
          r.active ? to : new Date(Math.min(to.getTime(), t.getTime())),
        );
        const allDay =
          kind === 'event' || kind === 'task'
            ? Boolean(r.extra?.allDay)
            : kind === 'vaccination' || kind === 'refill';
        for (const at of moments) {
          const o = occMap.get(`${r.id}:${at.toISOString()}`);
          if (!r.active && !o) continue;
          const lp = localParts(at, r.timezone);
          const open =
            !o || ['scheduled', 'notified', 'acknowledged', 'unanswered'].includes(o.status);
          const overdue =
            open &&
            at < t &&
            (kind === 'preventive' ||
              kind === 'vaccination' ||
              kind === 'refill' ||
              kind === 'task');
          let status: CalendarItemDto['status'] =
            o?.status ??
            (at < t ? (kind === 'medication' ? 'unanswered' : 'scheduled') : 'scheduled');
          if (overdue) status = 'overdue';
          const duration = kind === 'event' ? Number(r.extra?.duration ?? 0) : 0;
          items.push({
            key: `${kind}:${r.id}:${at.toISOString()}`,
            kind,
            id: r.source_id ?? r.id,
            reminderId: r.id,
            occurrenceId: o?.id ?? null,
            petId: r.pet_id,
            petName: r.pet_name,
            title: (r.extra?.title as string | undefined) ?? r.title,
            subtitle:
              kind === 'medication'
                ? ((r.extra?.dose as string) ?? r.body)
                : kind === 'preventive'
                  ? ((r.extra?.product as string) ?? null)
                  : kind === 'task'
                    ? ((r.extra?.assignees as string) ?? null)
                    : r.body,
            start: at.toISOString(),
            end: duration ? new Date(at.getTime() + duration * 60_000).toISOString() : null,
            allDay,
            localDate: lp.date,
            localTime: allDay ? null : timesOf(r).length || r.dtstart ? lp.time : null,
            timezone: r.timezone,
            status,
            recurring: Boolean(r.rrule),
            canEdit: r.can_edit && !MONEY_SOURCES.has(r.source_type),
            canComplete:
              r.can_complete && kind !== 'vaccination' && !MONEY_SOURCES.has(r.source_type),
            link:
              r.source_type === 'insurance_renewal'
                ? `/wallet/insurance?policy=${r.source_id}`
                : r.source_type === 'assistance_followup'
                  ? `/vet-bills/applications/${r.source_id}`
                  : r.source_type === 'checklist_item' && r.pet_id
                    ? `/pets/${r.pet_id}/checklists`
                    : null,
          });
        }
      }
    }

    // Vaccinations due without a reminder still show on their due date.
    if (want('vaccination')) {
      const rows = await tx<
        {
          id: string;
          pet_id: string;
          pet_name: string;
          vaccine_name: string;
          next_due_on: string;
          timezone: string;
          can_edit: boolean;
        }[]
      >`
        select v.id, v.pet_id, p.name as pet_name, v.vaccine_name, v.next_due_on, h.timezone, public.pp_has_pet_perm(v.pet_id, 'edit_records') as can_edit
          from public.vaccinations v join public.pets p on p.id = v.pet_id join public.households h on h.id = v.household_id
         where v.reminder_id is null and v.next_due_on is not null ${petFilter('v.pet_id')}`;
      for (const v of rows) {
        const at = zonedTimeToUtc(v.next_due_on, '09:00', v.timezone);
        if (at < from || at > to) continue;
        items.push({
          key: `vaccination:${v.id}`,
          kind: 'vaccination',
          id: v.id,
          reminderId: null,
          occurrenceId: null,
          petId: v.pet_id,
          petName: v.pet_name,
          title: `${v.vaccine_name} due — ${v.pet_name}`,
          subtitle: null,
          start: at.toISOString(),
          end: null,
          allDay: true,
          localDate: v.next_due_on,
          localTime: null,
          timezone: v.timezone,
          status: v.next_due_on < todayIn(v.timezone, t) ? 'overdue' : 'scheduled',
          recurring: false,
          canEdit: v.can_edit,
          canComplete: false,
        });
      }
    }

    const done = (s: CalendarItemDto['status']) =>
      s === 'completed' || s === 'skipped' || s === 'cancelled';
    return items
      .filter((i) => q.status === 'all' || (q.status === 'done' ? done(i.status) : !done(i.status)))
      .sort((a, b) =>
        a.allDay === b.allDay
          ? a.start.localeCompare(b.start)
          : a.localDate === b.localDate
            ? a.allDay
              ? -1
              : 1
            : a.start.localeCompare(b.start),
      );
  });
}

/** The household's time zone (reminders and the calendar use it, not the viewer's). */
export async function householdTimezone(
  ctx: AuthContext,
  householdId?: string,
): Promise<{ id: string; timezone: string }> {
  return withUser(ctx, async (tx) => {
    const [h] = await tx<{ id: string; timezone: string }[]>`
      select h.id, h.timezone from public.households h
        join public.household_members m on m.household_id = h.id and m.user_id = ${ctx.userId} and m.status = 'active'
       ${householdId ? tx`where h.id = ${householdId}` : tx``}
       order by (m.role = 'owner') desc limit 1`;
    if (!h) throw new AppError('NOT_FOUND', 'Set up your household first.');
    return h;
  });
}
