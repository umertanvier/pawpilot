import 'server-only';
import {
  AppError,
  describeRecurrence,
  parseRRule,
  toRRule,
  zonedTimeToUtc,
  type CareTaskCreateInput,
  type CareTaskDto,
  type OccurrenceStatus,
  type TaskCompletionDto,
  type TaskType,
} from '@pawpilot/shared';
import type { z } from 'zod';
import type { careTaskUpdateSchema, taskCompletionSchema } from '@pawpilot/shared';
import type { AuthContext } from '../auth';
import { now } from '../clock';
import { withService, withUser, type Tx } from '../db';
import { processPetPhoto } from '../images';
import { fileStore } from '../storage';
import { materializeReminders, reminderMoments, saveReminder, type ReminderRow } from './reminders';

/**
 * Care tasks (M09 §tasks): feeding, walks, grooming, litter, enrichment, custom — for a pet or the
 * whole household, once or repeating, assigned to people, with completions (and optional photo).
 * Reminders go through the shared engine; assignees are the reminder's recipients.
 */

type TaskRow = {
  id: string;
  household_id: string;
  pet_id: string | null;
  pet_name: string | null;
  task_type: TaskType;
  title: string;
  instructions: string | null;
  notes: string | null;
  start_date: string;
  local_time: string | null;
  rrule: string | null;
  until_date: string | null;
  timezone: string;
  lead_minutes: number[];
  requires_photo_proof: boolean;
  reminder_id: string | null;
  sitter_access_id: string | null;
  active: boolean;
  created_at: Date;
  can_edit: boolean;
  can_complete: boolean;
  remind: boolean;
};

const TASK = (tx: Tx) => tx`
  select t.*, p.name as pet_name,
         public.pp_can_household_item(t.household_id, t.pet_id, 'edit_records') as can_edit,
         (public.pp_can_household_item(t.household_id, t.pet_id, 'complete_tasks') or public.pp_sitter_can_see_task(t.id)) as can_complete,
         coalesce((select r.active from public.reminders r where r.id = t.reminder_id), false) as remind
    from public.care_tasks t left join public.pets p on p.id = t.pet_id`;

type AssigneeRow = { care_task_id: string; member_id: string; name: string };
type CompletionRow = {
  id: string;
  care_task_id: string;
  status: 'completed' | 'skipped';
  completed_at: Date;
  completed_by_name: string | null;
  note: string | null;
  photo_path: string | null;
  scheduled_for: Date | null;
};

const compDto = (c: CompletionRow): TaskCompletionDto => ({
  id: c.id,
  status: c.status,
  completedAt: new Date(c.completed_at).toISOString(),
  completedBy: c.completed_by_name,
  note: c.note,
  hasPhoto: Boolean(c.photo_path),
  scheduledFor: c.scheduled_for ? new Date(c.scheduled_for).toISOString() : null,
});

async function hydrate(tx: Tx, rows: TaskRow[]): Promise<CareTaskDto[]> {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const assignees = await tx<AssigneeRow[]>`
    select a.care_task_id, a.member_id, coalesce(nullif(mp.display_name, ''), mp.full_name, 'Member') as name
      from public.task_assignments a join public.household_members m on m.id = a.member_id
      left join public.member_profiles mp on mp.id = m.user_id
     where a.care_task_id = any(${ids}) order by name`;
  const completions = await tx<CompletionRow[]>`
    select c.id, c.care_task_id, c.status, c.completed_at, c.note, c.photo_path, o.scheduled_for,
           coalesce(nullif(mp.display_name, ''), mp.full_name) as completed_by_name
      from public.task_completions c
      left join public.reminder_occurrences o on o.id = c.occurrence_id
      left join public.member_profiles mp on mp.id = c.completed_by
     where c.care_task_id = any(${ids}) order by c.completed_at desc`;
  const reminderIds = rows.map((r) => r.reminder_id).filter((x): x is string => Boolean(x));
  const reminders = reminderIds.length
    ? await tx<ReminderRow[]>`select * from public.reminders where id = any(${reminderIds})`
    : [];
  const t = now();
  const horizon = new Date(t.getTime() + 60 * 86_400_000);
  const occ = reminderIds.length
    ? await tx<{ reminder_id: string; scheduled_for: Date; status: OccurrenceStatus }[]>`
        select reminder_id, scheduled_for, status from public.reminder_occurrences
         where reminder_id = any(${reminderIds}) and scheduled_for between ${new Date(t.getTime() - 2 * 86_400_000)} and ${horizon}`
    : [];
  return rows.map((r) => {
    const rem = reminders.find((x) => x.id === r.reminder_id);
    let nextDue: string | null = null;
    let nextStatus: OccurrenceStatus | null = null;
    if (rem && r.active) {
      // The earliest moment that is still open (a past unlogged one counts as due now).
      const moments = reminderMoments(rem, new Date(t.getTime() - 2 * 86_400_000), horizon);
      for (const at of moments) {
        const o = occ.find(
          (x) => x.reminder_id === rem.id && new Date(x.scheduled_for).getTime() === at.getTime(),
        );
        const open =
          !o || ['scheduled', 'notified', 'acknowledged', 'unanswered'].includes(o.status);
        if (open) {
          nextDue = at.toISOString();
          nextStatus = o?.status ?? (at < t ? 'unanswered' : 'scheduled');
          break;
        }
      }
    }
    const rule = r.rrule ? parseRRule(r.rrule) : null;
    return {
      id: r.id,
      householdId: r.household_id,
      petId: r.pet_id,
      petName: r.pet_name,
      taskType: r.task_type,
      title: r.title,
      instructions: r.instructions,
      notes: r.notes,
      startDate: r.start_date,
      time: r.local_time ? String(r.local_time).slice(0, 5) : null,
      rrule: r.rrule,
      recurrenceText: rule ? describeRecurrence(rule, r.start_date) : 'One time',
      untilDate: r.until_date,
      timezone: r.timezone,
      leadMinutes: r.lead_minutes,
      requiresPhotoProof: r.requires_photo_proof,
      remind: r.remind,
      reminderId: r.reminder_id,
      active: r.active,
      sitterAccessId: r.sitter_access_id,
      assignees: assignees
        .filter((a) => a.care_task_id === r.id)
        .map((a) => ({ memberId: a.member_id, name: a.name })),
      nextDue,
      nextDueStatus: nextStatus,
      recentCompletions: completions
        .filter((c) => c.care_task_id === r.id)
        .slice(0, 10)
        .map(compDto),
      canEdit: r.can_edit,
      canComplete: r.can_complete,
      createdAt: new Date(r.created_at).toISOString(),
    };
  });
}

export async function listTasks(
  ctx: AuthContext,
  q: {
    householdId?: string;
    petId?: string;
    mine?: boolean;
    includeInactive?: boolean;
    sitterAccessId?: string;
  },
): Promise<CareTaskDto[]> {
  return withUser(ctx, async (tx) => {
    const rows = await tx<TaskRow[]>`${TASK(tx)}
      where true
        ${q.householdId ? tx`and t.household_id = ${q.householdId}` : tx``}
        ${q.petId ? tx`and t.pet_id = ${q.petId}` : tx``}
        ${q.sitterAccessId ? tx`and t.sitter_access_id = ${q.sitterAccessId}` : tx``}
        ${q.includeInactive ? tx`` : tx`and t.active`}
        ${q.mine ? tx`and exists (select 1 from public.task_assignments a join public.household_members m on m.id = a.member_id where a.care_task_id = t.id and m.user_id = ${ctx.userId})` : tx``}
      order by t.active desc, t.title`;
    return hydrate(tx, rows);
  });
}

export async function getTask(ctx: AuthContext, id: string): Promise<CareTaskDto> {
  return withUser(ctx, async (tx) => {
    const rows = await tx<TaskRow[]>`${TASK(tx)} where t.id = ${id}`;
    if (!rows.length) throw new AppError('NOT_FOUND', 'We couldn’t find that task.');
    return (await hydrate(tx, rows))[0]!;
  });
}

async function syncReminder(
  tx: Tx,
  t: TaskRow,
  remind: boolean,
  recipients: string[],
): Promise<string | null> {
  const rule = t.rrule ? parseRRule(t.rrule) : null;
  const dtstart = rule
    ? null
    : zonedTimeToUtc(
        t.start_date,
        t.local_time ? String(t.local_time).slice(0, 5) : '09:00',
        t.timezone,
      );
  const id = await saveReminder(tx, t.reminder_id, {
    householdId: t.household_id,
    petId: t.pet_id,
    sourceType: 'care_task',
    sourceId: t.id,
    category: 'caregiver_task',
    title: t.pet_name ? `${t.title} for ${t.pet_name}` : t.title,
    body: t.instructions,
    rrule: t.rrule,
    times: [t.local_time ? String(t.local_time).slice(0, 5) : '09:00'],
    startDate: t.start_date,
    untilDate: t.until_date,
    dtstart,
    timezone: t.timezone,
    leadMinutes: t.lead_minutes,
    active: remind && t.active,
    recipients,
  });
  if (id !== t.reminder_id)
    await tx`update public.care_tasks set reminder_id = ${id} where id = ${t.id}`;
  return id;
}

async function recipientsOf(tx: Tx, taskId: string): Promise<string[]> {
  const rows = await tx<{ user_id: string }[]>`
    select m.user_id from public.task_assignments a join public.household_members m on m.id = a.member_id where a.care_task_id = ${taskId}`;
  return rows.map((r) => r.user_id);
}

async function setAssignees(tx: Tx, householdId: string, taskId: string, memberIds: string[]) {
  await tx`delete from public.task_assignments where care_task_id = ${taskId} and not (member_id = any(${memberIds}))`;
  for (const m of memberIds) {
    await tx`insert into public.task_assignments (household_id, care_task_id, member_id, assigned_by) values (${householdId}, ${taskId}, ${m}, (select auth.uid()))
             on conflict (care_task_id, member_id) do nothing`;
  }
}

export async function createTask(
  ctx: AuthContext,
  householdId: string,
  input: CareTaskCreateInput,
  opts: { sitterAccessId?: string | null } = {},
): Promise<CareTaskDto> {
  const id = await withUser(ctx, async (tx) => {
    const [h] = await tx<
      { timezone: string }[]
    >`select timezone from public.households where id = ${householdId}`;
    if (!h) throw new AppError('NOT_FOUND', 'We couldn’t find that household.');
    const [row] = await tx<{ id: string }[]>`
      insert into public.care_tasks (household_id, pet_id, task_type, title, instructions, notes, start_date, local_time, rrule, until_date, timezone, lead_minutes, requires_photo_proof, sitter_access_id)
      values (${householdId}, ${input.petId}, ${input.taskType}, ${input.title}, ${input.instructions}, ${input.notes}, ${input.startDate}, ${input.time},
              ${input.recurrence ? toRRule({ ...input.recurrence, until: input.untilDate ?? undefined }) : null}, ${input.untilDate ?? null}, ${h.timezone},
              ${input.leadMinutes}, ${input.requiresPhotoProof}, ${opts.sitterAccessId ?? null})
      returning id`;
    const taskId = row!.id;
    if (input.assigneeMemberIds.length)
      await setAssignees(tx, householdId, taskId, input.assigneeMemberIds);
    const [t] = await tx<TaskRow[]>`${TASK(tx)} where t.id = ${taskId}`;
    await syncReminder(tx, t!, input.remind, await recipientsOf(tx, taskId));
    return taskId;
  });
  await materializeReminders();
  await notifyAssignees(ctx, id, 'assigned');
  return getTask(ctx, id);
}

export async function updateTask(
  ctx: AuthContext,
  id: string,
  patch: z.output<typeof careTaskUpdateSchema>,
): Promise<CareTaskDto> {
  const beforeAssignees = (await getTask(ctx, id)).assignees.map((a) => a.memberId);
  await withUser(ctx, async (tx) => {
    const [cur] = await tx<TaskRow[]>`${TASK(tx)} where t.id = ${id}`;
    if (!cur) throw new AppError('NOT_FOUND', 'We couldn’t find that task.');
    if (!cur.can_edit)
      throw new AppError('FORBIDDEN', 'You don’t have permission to change this task.');
    const cols: Record<string, unknown> = {};
    if (patch.petId !== undefined) cols.pet_id = patch.petId;
    if (patch.taskType !== undefined) cols.task_type = patch.taskType;
    if (patch.title !== undefined) cols.title = patch.title;
    if (patch.instructions !== undefined) cols.instructions = patch.instructions;
    if (patch.notes !== undefined) cols.notes = patch.notes;
    if (patch.startDate !== undefined) cols.start_date = patch.startDate;
    if (patch.time !== undefined) cols.local_time = patch.time;
    if (patch.untilDate !== undefined) cols.until_date = patch.untilDate;
    if (patch.recurrence !== undefined)
      cols.rrule = patch.recurrence
        ? toRRule({ ...patch.recurrence, until: patch.untilDate ?? cur.until_date ?? undefined })
        : null;
    if (patch.leadMinutes !== undefined) cols.lead_minutes = patch.leadMinutes;
    if (patch.requiresPhotoProof !== undefined)
      cols.requires_photo_proof = patch.requiresPhotoProof;
    if (patch.active !== undefined) cols.active = patch.active;
    if (Object.keys(cols).length)
      await tx`update public.care_tasks set ${tx(cols)} where id = ${id}`;
    if (patch.assigneeMemberIds !== undefined)
      await setAssignees(tx, cur.household_id, id, patch.assigneeMemberIds);
    const [t] = await tx<TaskRow[]>`${TASK(tx)} where t.id = ${id}`;
    await syncReminder(tx, t!, patch.remind ?? cur.remind, await recipientsOf(tx, id));
  });
  await materializeReminders();
  if (patch.assigneeMemberIds) {
    const added = patch.assigneeMemberIds.filter((m) => !beforeAssignees.includes(m));
    if (added.length) await notifyAssignees(ctx, id, 'assigned', added);
  }
  return getTask(ctx, id);
}

export async function deleteTask(ctx: AuthContext, id: string): Promise<void> {
  await withUser(ctx, async (tx) => {
    const [t] = await tx<
      { reminder_id: string | null; household_id: string }[]
    >`delete from public.care_tasks where id = ${id} returning reminder_id, household_id`;
    if (!t) throw new AppError('NOT_FOUND', 'We couldn’t find that task.');
    if (t.reminder_id) await tx`delete from public.reminders where id = ${t.reminder_id}`;
  });
}

/** "Done it anyway": a completion not tied to a scheduled moment (or tied to one by time). */
export async function completeTask(
  ctx: AuthContext,
  id: string,
  input: z.output<typeof taskCompletionSchema>,
): Promise<TaskCompletionDto> {
  const task = await getTask(ctx, id);
  if (!task.canComplete)
    throw new AppError('FORBIDDEN', 'You don’t have permission to complete this task.');
  if (task.reminderId && input.scheduledFor) {
    const { actOnOccurrence } = await import('./reminders');
    const r = await actOnOccurrence(ctx, {
      reminderId: task.reminderId,
      scheduledFor: input.scheduledFor,
      action: input.status === 'completed' ? 'complete' : 'skip',
      note: input.note ?? null,
    });
    const [c] = await withService(
      (tx) => tx<CompletionRow[]>`
      select c.id, c.care_task_id, c.status, c.completed_at, c.note, c.photo_path, o.scheduled_for, null::text as completed_by_name
        from public.task_completions c left join public.reminder_occurrences o on o.id = c.occurrence_id where c.occurrence_id = ${r.occurrenceId}`,
    );
    return compDto(c!);
  }
  const [c] = await withUser(
    ctx,
    (tx) => tx<CompletionRow[]>`
    insert into public.task_completions (household_id, care_task_id, status, note, completed_at, completed_by)
    values (${task.householdId}, ${id}, ${input.status}, ${input.note ?? null}, ${now()}, ${ctx.userId})
    returning id, care_task_id, status, completed_at, note, photo_path, null::timestamptz as scheduled_for, null::text as completed_by_name`,
  );
  return compDto(c!);
}

export async function undoCompletion(ctx: AuthContext, completionId: string): Promise<void> {
  const del = await withUser(ctx, async (tx) => {
    const [c] = await tx<
      { occurrence_id: string | null; photo_path: string | null }[]
    >`delete from public.task_completions where id = ${completionId} returning occurrence_id, photo_path`;
    return c ?? null;
  });
  if (!del) throw new AppError('NOT_FOUND', 'That completion was already removed.');
  if (del.occurrence_id)
    await withService(
      (
        tx,
      ) => tx`update public.reminder_occurrences set status = case when scheduled_for <= now() then 'notified'::public.pp_occurrence_status else 'scheduled'::public.pp_occurrence_status end,
                                 completed_at = null, completed_by = null where id = ${del.occurrence_id}`,
    );
  if (del.photo_path)
    await fileStore()
      .remove('task-photos', [del.photo_path])
      .catch(() => {});
}

/** Photo proof for a completion: JPG/PNG, re-encoded, location data removed. */
export async function setCompletionPhoto(
  ctx: AuthContext,
  completionId: string,
  bytes: Uint8Array,
): Promise<{ ok: true }> {
  const [c] = await withUser(
    ctx,
    (tx) => tx<
      { id: string; household_id: string; completed_by: string | null; photo_path: string | null }[]
    >`
    select id, household_id, completed_by, photo_path from public.task_completions where id = ${completionId}`,
  );
  if (!c) throw new AppError('NOT_FOUND');
  if (c.completed_by !== ctx.userId)
    throw new AppError('FORBIDDEN', 'Only the person who completed the task can add the photo.');
  const photo = await processPetPhoto(bytes);
  const path = `${c.household_id}/${completionId}.jpg`;
  await fileStore().put('task-photos', path, photo.large, 'image/jpeg');
  await withService(
    (tx) => tx`update public.task_completions set photo_path = ${path} where id = ${completionId}`,
  );
  return { ok: true };
}

export async function readCompletionPhoto(
  ctx: AuthContext,
  completionId: string,
): Promise<Uint8Array> {
  const [c] = await withUser(
    ctx,
    (tx) =>
      tx<
        { photo_path: string | null }[]
      >`select photo_path from public.task_completions where id = ${completionId}`,
  );
  if (!c?.photo_path) throw new AppError('NOT_FOUND');
  const bytes = await fileStore().get('task-photos', c.photo_path);
  if (!bytes) throw new AppError('NOT_FOUND');
  return bytes;
}

async function notifyAssignees(
  ctx: AuthContext,
  taskId: string,
  kind: 'assigned',
  only?: string[],
) {
  const { notifyUser } = await import('../notify/engine');
  const rows = await withService(
    (tx) => tx<
      {
        user_id: string;
        member_id: string;
        title: string;
        pet_name: string | null;
        household_id: string;
      }[]
    >`
    select m.user_id, m.id as member_id, t.title, p.name as pet_name, t.household_id
      from public.task_assignments a join public.household_members m on m.id = a.member_id
      join public.care_tasks t on t.id = a.care_task_id left join public.pets p on p.id = t.pet_id
     where a.care_task_id = ${taskId}`,
  );
  for (const r of rows) {
    if (r.user_id === ctx.userId) continue;
    if (only && !only.includes(r.member_id)) continue;
    await notifyUser(r.user_id, {
      householdId: r.household_id,
      category: 'caregiver_task',
      title: `You were assigned: ${r.title}${r.pet_name ? ` for ${r.pet_name}` : ''}`,
      body: 'Open the task for instructions and times.',
      deepLink: `/family/tasks?task=${taskId}`,
      entityType: 'care_task',
      entityId: taskId,
      dedupeKey: `task:${taskId}:${kind}:${r.user_id}:${Date.now().toString(36).slice(0, -3)}`,
    });
  }
}
