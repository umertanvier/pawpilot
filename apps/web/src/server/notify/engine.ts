import 'server-only';
import {
  DEFAULT_CHANNEL_PREFS,
  addDays,
  formatTimeOfDay,
  inQuietHours,
  localParts,
  quietHoursEnd,
  type ChannelPrefs,
  type NotificationCategory,
} from '@pawpilot/shared';
import { now } from '../clock';
import { withService, type Tx } from '../db';
import { emailConfigured, env } from '../env';
import { materializeReminders, type ReminderRow } from '../services/reminders';
import { EmailServiceError, sendEmail } from './email';
import { getPushReceipts, sendPush, type PushMessage } from './push';

/**
 * Notification engine (D-054). Runs every minute from the scheduler:
 *   1. create reminder occurrences ahead of time,
 *   2. turn due "remind me" moments into notifications (one per person, never twice),
 *   3. mark doses nobody logged and send one follow-up,
 *   4. send queued push/email deliveries (holding non-urgent push during quiet hours),
 *   5. read push receipts and switch off phones that no longer accept notifications.
 */

const MIN = 60_000;
const HOUR = 60 * MIN;
/** A stage that was due longer ago than this (e.g. the server was down) is not sent late. */
const STALE_AFTER = 6 * HOUR;
/** Doses still unlogged this long after their time are marked "Not logged". */
const UNANSWERED_AFTER_MIN = 60;

// ───────────────────────────── recipients & preferences ─────────────────────────────

type Prefs = {
  channels: ChannelPrefs;
  quiet_hours_start: string | null;
  quiet_hours_end: string | null;
  quiet_hours_bypass: NotificationCategory[];
  missed_followup_minutes: number;
};

type Recipient = { user_id: string; email: string; timezone: string; role: string; prefs: Prefs };

const PERM_FOR: Partial<Record<NotificationCategory, 'view' | 'view_health' | 'view_expenses'>> = {
  money: 'view_expenses',
  medication: 'view_health',
  vaccination: 'view_health',
  preventive_care: 'view_health',
};

function parseArray<T extends string>(raw: unknown): T[] {
  if (Array.isArray(raw)) return raw as T[];
  return String(raw ?? '')
    .replace(/[{}"]/g, '')
    .split(',')
    .filter(Boolean) as T[];
}

function normalizePrefs(row: (Partial<Prefs> & { channels?: unknown }) | undefined): Prefs {
  const stored = (row?.channels ?? {}) as Partial<ChannelPrefs>;
  const channels = { ...DEFAULT_CHANNEL_PREFS };
  for (const k of Object.keys(channels) as NotificationCategory[]) {
    if (stored[k]) channels[k] = { ...channels[k], ...stored[k] };
  }
  return {
    channels,
    quiet_hours_start: row?.quiet_hours_start ? String(row.quiet_hours_start).slice(0, 5) : null,
    quiet_hours_end: row?.quiet_hours_end ? String(row.quiet_hours_end).slice(0, 5) : null,
    quiet_hours_bypass: row
      ? parseArray<NotificationCategory>(row.quiet_hours_bypass)
      : ['medication'],
    missed_followup_minutes: row?.missed_followup_minutes ?? 60,
  };
}

/** Everyone who should get a reminder: people who can see the pet (or the household for household-wide items). */
async function recipientsFor(
  tx: Tx,
  householdId: string,
  petId: string | null,
  category: NotificationCategory,
  only: string[] = [],
): Promise<Recipient[]> {
  const perm = PERM_FOR[category] ?? 'view';
  const rows = await tx<
    (Recipient & { prefs: unknown; has_prefs: boolean } & Record<string, unknown>)[]
  >`
    select m.user_id, m.role::text as role, pr.email::text as email, pr.timezone,
           unp.user_id is not null as has_prefs, unp.channels, unp.quiet_hours_start::text as quiet_hours_start,
           unp.quiet_hours_end::text as quiet_hours_end, unp.quiet_hours_bypass, unp.missed_followup_minutes
      from public.household_members m
      join public.profiles pr on pr.id = m.user_id and pr.deactivated_at is null
      left join public.user_notification_preferences unp on unp.user_id = m.user_id
     where m.household_id = ${householdId} and m.status = 'active'
       and ${petId ? tx`public.pp_user_has_pet_perm(m.user_id, ${petId}, ${perm})` : tx`m.role in ('owner', 'family')`}
       ${only.length ? tx`and m.user_id = any(${only})` : tx``}`;
  return rows.map((r) => ({
    user_id: r.user_id,
    email: r.email,
    timezone: r.timezone,
    role: r.role,
    prefs: normalizePrefs(r.has_prefs ? (r as unknown as Prefs) : undefined),
  }));
}

async function recipientById(tx: Tx, userId: string): Promise<Recipient | null> {
  const [r] = await tx<
    (Record<string, unknown> & {
      user_id: string;
      role: string;
      email: string;
      timezone: string;
      has_prefs: boolean;
    })[]
  >`
    select pr.id as user_id, 'owner'::text as role, pr.email::text as email, pr.timezone, unp.user_id is not null as has_prefs,
           unp.channels, unp.quiet_hours_start::text as quiet_hours_start, unp.quiet_hours_end::text as quiet_hours_end,
           unp.quiet_hours_bypass, unp.missed_followup_minutes
      from public.profiles pr
      left join public.user_notification_preferences unp on unp.user_id = pr.id
     where pr.id = ${userId} and pr.deactivated_at is null`;
  if (!r) return null;
  return {
    user_id: r.user_id,
    email: r.email,
    timezone: r.timezone,
    role: r.role,
    prefs: normalizePrefs(r.has_prefs ? (r as unknown as Prefs) : undefined),
  };
}

// ───────────────────────────── creating notifications ─────────────────────────────

export interface NotificationInput {
  householdId: string | null;
  category: NotificationCategory;
  title: string;
  body: string;
  deepLink: string | null;
  occurrenceId?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  dedupeKey: string;
  /** Send right away even in quiet hours (used for urgent account alerts). */
  urgent?: boolean;
}

/**
 * Create one in-app notification per recipient and queue push/email deliveries according to
 * each person's preferences. Returns how many new notifications were created (duplicates are skipped).
 */
export async function createNotifications(
  tx: Tx,
  recipients: Recipient[],
  n: NotificationInput,
): Promise<number> {
  const t = now();
  let created = 0;
  for (const who of recipients) {
    const [row] = await tx<{ id: string }[]>`
      insert into public.notifications (household_id, user_id, category, title, body, deep_link, occurrence_id, entity_type, entity_id, dedupe_key, created_at)
      values (${n.householdId}, ${who.user_id}, ${n.category}, ${n.title.slice(0, 200)}, ${n.body.slice(0, 1000)},
              ${n.deepLink}, ${n.occurrenceId ?? null}, ${n.entityType ?? null}, ${n.entityId ?? null}, ${n.dedupeKey.slice(0, 300)}, ${t})
      on conflict (user_id, dedupe_key) do nothing
      returning id`;
    if (!row) continue;
    created++;
    const pref = who.prefs.channels[n.category] ?? { push: true, email: false };

    // Push: one delivery per registered phone.
    const tokens = await tx<{ id: string }[]>`
      select id from public.push_tokens where user_id = ${who.user_id} and invalidated_at is null`;
    if (tokens.length) {
      if (!pref.push) {
        await tx`insert into public.notification_deliveries (notification_id, user_id, channel, status, send_after, created_at)
                 values (${row.id}, ${who.user_id}, 'push', 'suppressed_pref', ${t}, ${t})`;
      } else {
        const quiet =
          !n.urgent &&
          !who.prefs.quiet_hours_bypass.includes(n.category) &&
          who.prefs.quiet_hours_start &&
          who.prefs.quiet_hours_end &&
          inQuietHours(
            localParts(t, who.timezone).time,
            who.prefs.quiet_hours_start,
            who.prefs.quiet_hours_end,
          );
        const sendAfter = quiet ? quietHoursEnd(t, who.timezone, who.prefs.quiet_hours_end!) : t;
        for (const tok of tokens) {
          await tx`insert into public.notification_deliveries (notification_id, user_id, channel, push_token_id, status, send_after, created_at)
                   values (${row.id}, ${who.user_id}, 'push', ${tok.id}, 'queued', ${sendAfter}, ${t})`;
        }
      }
    }
    // Email: only when the person turned it on and email is set up on the server. Email is silent,
    // so quiet hours don't hold it back.
    if (pref.email && emailConfigured() && who.email) {
      await tx`insert into public.notification_deliveries (notification_id, user_id, channel, status, send_after, created_at)
               values (${row.id}, ${who.user_id}, 'email', 'queued', ${t}, ${t})`;
    }
  }
  return created;
}

/** A notification for one person (not tied to a reminder), e.g. "your document is ready to review". */
export async function notifyUser(userId: string, n: NotificationInput): Promise<number> {
  return withService(async (tx) => {
    const who = await recipientById(tx, userId);
    return who ? createNotifications(tx, [who], n) : 0;
  });
}

// ───────────────────────────── wording ─────────────────────────────

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function prettyDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

/** "today", "tomorrow" or "on Nov 20, 2026" — relative to the local day of `ref`. */
function dayWords(date: string, ref: Date, tz: string): string {
  const today = localParts(ref, tz).date;
  if (date === today) return 'today';
  if (date === addDays(today, 1)) return 'tomorrow';
  return `on ${prettyDate(date)}`;
}

function whenWords(at: Date, ref: Date, tz: string): string {
  const { date, time } = localParts(at, tz);
  return `${dayWords(date, ref, tz)} at ${formatTimeOfDay(time)}`;
}

const isoDates = (s: string) => s.replace(/\b(\d{4}-\d{2}-\d{2})\b/g, (d) => prettyDate(d));

function deepLinkFor(
  r: Pick<ReminderRow, 'source_type' | 'source_id' | 'pet_id' | 'timezone'>,
  at: Date,
): string {
  switch (r.source_type) {
    case 'medication_schedule':
    case 'refill':
      return r.pet_id && r.source_id
        ? `/pets/${r.pet_id}/health/medications/${r.source_id}`
        : '/calendar';
    case 'vaccination_due':
      return r.pet_id ? `/pets/${r.pet_id}/health?tab=vaccinations` : '/calendar';
    case 'preventive_care':
      return r.pet_id ? `/pets/${r.pet_id}/health?tab=preventive` : '/calendar';
    case 'care_task':
      return r.source_id ? `/family/tasks?task=${r.source_id}` : '/family/tasks';
    case 'insurance_renewal':
      return r.source_id ? `/wallet/insurance?policy=${r.source_id}` : '/wallet/insurance';
    case 'assistance_followup':
      return r.source_id ? `/vet-bills/applications/${r.source_id}` : '/vet-bills/applications';
    case 'checklist_item':
      return r.pet_id ? `/pets/${r.pet_id}/checklists` : '/pets';
    default:
      return `/calendar?date=${localParts(at, r.timezone).date}`;
  }
}

type Stage = { kind: 'lead'; lead: number } | { kind: 'snooze'; n: number } | { kind: 'followup' };

export function composeMessage(
  r: Pick<ReminderRow, 'source_type' | 'title' | 'body' | 'timezone' | 'dtstart'>,
  at: Date,
  stage: Stage,
  ref: Date,
): { title: string; body: string } {
  const body = r.body ? isoDates(r.body) : '';
  const dateOnly =
    r.source_type === 'vaccination_due' ||
    r.source_type === 'refill' ||
    r.source_type === 'preventive_care' ||
    r.source_type === 'insurance_renewal' ||
    r.source_type === 'assistance_followup';
  const when = dateOnly
    ? dayWords(localParts(at, r.timezone).date, ref, r.timezone)
    : whenWords(at, ref, r.timezone);
  if (stage.kind === 'followup') {
    if (r.source_type === 'care_task')
      return {
        title: 'Nobody has marked this task done yet',
        body: `${r.title} was due ${whenWords(at, ref, r.timezone)}. If it’s done, mark it so everyone knows.`,
      };
    return {
      title: 'Nobody has logged this dose yet',
      body: `${r.title} was due ${whenWords(at, ref, r.timezone)}. If it was given, log it so everyone in your household knows.`,
    };
  }
  if (stage.kind === 'snooze')
    return { title: `Reminder: ${r.title}`, body: body || `Scheduled ${when}.` };
  const upcoming = stage.lead > 0 && at.getTime() > ref.getTime();
  switch (r.source_type) {
    case 'medication_schedule':
      return upcoming
        ? { title: `Coming up: ${r.title}`, body: `Due ${when}. ${body}`.trim() }
        : { title: `Time for ${r.title}`, body: body || 'Log it once it’s given.' };
    case 'vaccination_due':
      return {
        title: r.title,
        body: `Due ${when}. ${body ? body.replace(/^Due [^(]*/, '').trim() : ''}`.trim(),
      };
    case 'refill':
      return { title: r.title, body: body || `Due ${when}.` };
    case 'preventive_care':
      return { title: r.title, body: [`Due ${when}.`, body].filter(Boolean).join(' ') };
    case 'insurance_renewal':
      return { title: r.title, body: [`Renews ${when}.`, body].filter(Boolean).join(' ') };
    case 'assistance_followup':
      return { title: r.title, body: [`Planned for ${when}.`, body].filter(Boolean).join(' ') };
    case 'checklist_item':
      return {
        title: `Checklist: ${r.title}`,
        body: [`Planned for ${when}.`, body].filter(Boolean).join(' '),
      };
    case 'care_task':
      return upcoming
        ? { title: `Coming up: ${r.title}`, body: [`Due ${when}.`, body].filter(Boolean).join(' ') }
        : { title: r.title, body: body || 'Mark it done once it’s finished.' };
    case 'appointment':
    case 'calendar_event':
    default: {
      const cap = when.charAt(0).toUpperCase() + when.slice(1);
      return { title: r.title, body: [cap, body].filter(Boolean).join(' · ') };
    }
  }
}

// ───────────────────────────── 2. due reminders ─────────────────────────────

type DueRow = ReminderRow & {
  occ_id: string;
  scheduled_for: Date;
  occ_status: string;
  snoozed_until: Date | null;
  snooze_count: number;
  notified_at: Date | null;
  occ_created_at: Date;
};

/** Turn due reminder stages (each "remind me before" + snoozes) into notifications. */
export async function dispatchDue(): Promise<number> {
  const t = now();
  const rows = await withService(
    (tx) => tx<DueRow[]>`
      select r.*, o.id as occ_id, o.scheduled_for, o.status::text as occ_status, o.snoozed_until, o.snooze_count,
             o.notified_at, o.created_at as occ_created_at
        from public.reminder_occurrences o
        join public.reminders r on r.id = o.reminder_id and r.active
       where o.status in ('scheduled', 'notified')
         and o.scheduled_for > ${new Date(t.getTime() - 24 * HOUR)}
         and (
           exists (select 1 from unnest(r.lead_minutes) l
                    where o.scheduled_for - make_interval(mins => l) <= ${t}
                      and o.scheduled_for - make_interval(mins => l) > coalesce(o.notified_at, '-infinity'::timestamptz))
           or (o.snoozed_until is not null and o.snoozed_until <= ${t}
               and o.snoozed_until > coalesce(o.notified_at, '-infinity'::timestamptz))
         )
       order by o.scheduled_for
       limit 500`,
  );
  let created = 0;
  for (const o of rows) {
    const at = new Date(o.scheduled_for);
    const last = o.notified_at ? new Date(o.notified_at).getTime() : -Infinity;
    // Latest stage that is due and not yet sent.
    let stage: Stage | null = null;
    let fireAt = -Infinity;
    for (const l of [...o.lead_minutes].sort((a, b) => b - a)) {
      const f = at.getTime() - l * MIN;
      if (f <= t.getTime() && f > last && f > fireAt) {
        stage = { kind: 'lead', lead: l };
        fireAt = f;
      }
    }
    if (o.snoozed_until) {
      const s = new Date(o.snoozed_until).getTime();
      if (s <= t.getTime() && s > last && s >= fireAt) {
        stage = { kind: 'snooze', n: o.snooze_count };
        fireAt = s;
      }
    }
    // Never alert for moments that already passed when the schedule was created, or after an outage.
    const createdLate =
      new Date(o.occ_created_at).getTime() > fireAt + 5 * MIN && stage?.kind === 'lead';
    const stale = t.getTime() - fireAt > STALE_AFTER;
    await withService(async (tx) => {
      if (stage && !createdLate && !stale) {
        const recipients = await recipientsFor(
          tx,
          o.household_id,
          o.pet_id,
          o.category,
          parseArray<string>(o.recipients),
        );
        const msg = composeMessage(o, at, stage, t);
        const key =
          stage.kind === 'snooze'
            ? `occ:${o.occ_id}:S${stage.n}`
            : `occ:${o.occ_id}:L${(stage as { lead: number }).lead}`;
        created += await createNotifications(tx, recipients, {
          householdId: o.household_id,
          category: o.category,
          title: msg.title,
          body: msg.body,
          deepLink: deepLinkFor(o, at),
          occurrenceId: o.occ_id,
          entityType: o.source_type,
          entityId: o.source_id,
          dedupeKey: key,
        });
      }
      await tx`update public.reminder_occurrences
                  set notified_at = ${t},
                      status = case when scheduled_for <= ${t} and status = 'scheduled' then 'notified'::public.pp_occurrence_status else status end
                where id = ${o.occ_id}`;
    });
  }
  // Moments that passed with nothing to send (e.g. all stages already sent) still become "notified".
  await withService(
    (tx) => tx`update public.reminder_occurrences set status = 'notified'
                where status = 'scheduled' and scheduled_for <= ${t} and snoozed_until is null
                  and scheduled_for > ${new Date(t.getTime() - 48 * HOUR)} and notified_at is not null`,
  );
  return created;
}

// ───────────────────────────── 3. doses nobody logged ─────────────────────────────

/**
 * Doses with no log an hour after their time are shown as "Not logged" (never "missed" or "not
 * given" — we don't know). Each person gets one gentle follow-up after their chosen delay.
 */
export async function detectUnanswered(): Promise<{ marked: number; followups: number }> {
  const t = now();
  const marked = await withService(
    (tx) => tx`
      update public.reminder_occurrences o set status = 'unanswered', unanswered_at = ${t}
        from public.reminders r
       where r.id = o.reminder_id and r.source_type in ('medication_schedule', 'care_task')
         and o.status in ('scheduled', 'notified')
         and (o.snoozed_until is null or o.snoozed_until <= ${new Date(t.getTime() - UNANSWERED_AFTER_MIN * MIN)})
         and o.scheduled_for <= ${new Date(t.getTime() - UNANSWERED_AFTER_MIN * MIN)}
         and not exists (select 1 from public.medication_logs ml where ml.occurrence_id = o.id)
         and not exists (select 1 from public.task_completions tc where tc.occurrence_id = o.id)`,
  );
  // Follow-ups: only for doses people were actually reminded about, within the last day.
  const rows = await withService(
    (tx) => tx<DueRow[]>`
      select r.*, o.id as occ_id, o.scheduled_for, o.status::text as occ_status, o.snoozed_until, o.snooze_count,
             o.notified_at, o.created_at as occ_created_at
        from public.reminder_occurrences o
        join public.reminders r on r.id = o.reminder_id and r.active and r.source_type in ('medication_schedule', 'care_task')
       where o.status in ('notified', 'unanswered')
         and o.notified_at is not null
         and o.scheduled_for between ${new Date(t.getTime() - 24 * HOUR)} and ${new Date(t.getTime() - 15 * MIN)}
         and not exists (select 1 from public.medication_logs ml where ml.occurrence_id = o.id)
         and not exists (select 1 from public.task_completions tc where tc.occurrence_id = o.id)
       limit 500`,
  );
  let followups = 0;
  for (const o of rows) {
    const at = new Date(o.scheduled_for);
    if (new Date(o.occ_created_at).getTime() > at.getTime()) continue;
    await withService(async (tx) => {
      const isTask = o.source_type === 'care_task';
      const assigned = parseArray<string>(o.recipients);
      // Doses: the people who were reminded. Tasks: the assignees plus the owner/family, so a
      // missed task reaches someone who can step in.
      const everyone = isTask
        ? (await recipientsFor(tx, o.household_id, o.pet_id, 'missed_task')).filter(
            (w) =>
              !assigned.length ||
              assigned.includes(w.user_id) ||
              w.role === 'owner' ||
              w.role === 'family',
          )
        : await recipientsFor(tx, o.household_id, o.pet_id, 'medication', assigned);
      const due = everyone.filter(
        (w) => at.getTime() + w.prefs.missed_followup_minutes * MIN <= t.getTime(),
      );
      if (!due.length) return;
      const msg = composeMessage(o, at, { kind: 'followup' }, t);
      followups += await createNotifications(tx, due, {
        householdId: o.household_id,
        category: isTask ? 'missed_task' : 'medication',
        title: msg.title,
        body: msg.body,
        deepLink: deepLinkFor(o, at),
        occurrenceId: o.occ_id,
        entityType: o.source_type,
        entityId: o.source_id,
        dedupeKey: `occ:${o.occ_id}:unanswered`,
      });
    });
  }
  return { marked: marked.count, followups };
}

// ───────────────────────────── 4. sending ─────────────────────────────

type QueuedDelivery = {
  id: string;
  channel: 'push' | 'email';
  attempts: number;
  user_id: string;
  token: string | null;
  token_id: string | null;
  token_invalid: boolean;
  email: string;
  title: string;
  body: string;
  deep_link: string | null;
  category: NotificationCategory;
  notification_id: string;
  read_at: Date | null;
  archived_at: Date | null;
  occ_status: string | null;
  occurrence_id: string | null;
  reminder_id: string | null;
  scheduled_for: Date | null;
  source_type: string | null;
  deferred: boolean;
};

const MAX_ATTEMPTS = 4;

function backoff(attempts: number): Date {
  return new Date(now().getTime() + Math.min(60, 2 ** attempts) * MIN);
}

export async function sendQueuedDeliveries(
  limit = 200,
): Promise<{ sent: number; failed: number; held: number }> {
  const t = now();
  const batch = await withService(
    (tx) => tx<QueuedDelivery[]>`
      with claimed as (
        select d.id from public.notification_deliveries d
         where d.status = 'queued' and d.send_after <= ${t}
         order by d.send_after
         limit ${limit}
         for update skip locked
      )
      update public.notification_deliveries d
         set attempts = d.attempts + 1, attempted_at = ${t}
        from claimed c, public.notifications n
        left join public.reminder_occurrences o on o.id = n.occurrence_id
        left join public.reminders r on r.id = o.reminder_id
        join public.profiles pr on pr.id = n.user_id
       where d.id = c.id and n.id = d.notification_id
      returning d.id, d.channel::text as channel, d.attempts, d.user_id, d.push_token_id as token_id,
                (select expo_push_token from public.push_tokens pt where pt.id = d.push_token_id) as token,
                coalesce((select invalidated_at is not null from public.push_tokens pt where pt.id = d.push_token_id), false) as token_invalid,
                pr.email::text as email, n.title, n.body, n.deep_link, n.category, n.id as notification_id, n.read_at, n.archived_at,
                o.status::text as occ_status, n.occurrence_id, o.reminder_id, o.scheduled_for, r.source_type::text as source_type,
                d.send_after > d.created_at + interval '1 minute' as deferred`,
  );
  let sent = 0;
  let failed = 0;
  let held = 0;

  const finish = (
    id: string,
    status: string,
    extra: { providerId?: string; error?: string; retryAt?: Date } = {},
  ) =>
    withService((tx) =>
      extra.retryAt
        ? tx`update public.notification_deliveries set status = 'queued', send_after = ${extra.retryAt}, error = ${extra.error?.slice(0, 500) ?? null} where id = ${id}`
        : tx`update public.notification_deliveries
                set status = ${status}::public.pp_delivery_status, provider_message_id = ${extra.providerId ?? null},
                    error = ${extra.error?.slice(0, 500) ?? null},
                    delivered_at = case when ${status} = 'delivered' then now() else delivered_at end
              where id = ${id}`,
    );

  const pushes: { d: QueuedDelivery; msg: PushMessage }[] = [];
  for (const d of batch) {
    const handled =
      d.read_at ||
      d.archived_at ||
      (d.occ_status && ['completed', 'skipped', 'cancelled'].includes(d.occ_status));
    if (handled) {
      // Someone already dealt with it while it was held for quiet hours — don't wake anyone up for it.
      await finish(d.id, d.deferred ? 'suppressed_quiet_hours' : 'deduplicated');
      held++;
      continue;
    }
    if (d.channel === 'push') {
      if (!d.token || d.token_invalid) {
        await finish(d.id, 'failed', { error: 'This phone no longer receives notifications.' });
        failed++;
        continue;
      }
      const dose = d.source_type === 'medication_schedule' && d.reminder_id && d.scheduled_for;
      pushes.push({
        d,
        msg: {
          to: d.token,
          title: d.title,
          body: d.body,
          sound: 'default',
          priority: 'high',
          channelId: d.category === 'medication' ? 'medication' : 'reminders',
          ...(dose ? { categoryId: 'dose' } : {}),
          data: {
            url: d.deep_link,
            notificationId: d.notification_id,
            ...(dose
              ? {
                  reminderId: d.reminder_id,
                  scheduledFor: new Date(d.scheduled_for!).toISOString(),
                }
              : {}),
          },
        },
      });
    } else {
      try {
        const res = await sendEmail({
          to: d.email,
          subject: d.title,
          heading: d.title,
          body: d.body,
          actionLabel: 'Open PawPilot',
          actionUrl: d.deep_link ? `${env.appBaseUrl}${d.deep_link}` : env.appBaseUrl,
          footer:
            'You get this email because email reminders are on. Change this in PawPilot → Settings → Notifications.',
          idempotencyKey: `delivery-${d.id}`,
        });
        await finish(d.id, 'sent', { providerId: res.id });
        sent++;
      } catch (e) {
        const retry = e instanceof EmailServiceError ? e.retryable : true;
        if (retry && d.attempts < MAX_ATTEMPTS)
          await finish(d.id, 'queued', {
            error: (e as Error).message,
            retryAt: backoff(d.attempts),
          });
        else {
          await finish(d.id, 'failed', { error: (e as Error).message });
          failed++;
        }
      }
    }
  }

  for (let i = 0; i < pushes.length; i += 100) {
    const chunk = pushes.slice(i, i + 100);
    try {
      const tickets = await sendPush(chunk.map((p) => p.msg));
      for (let j = 0; j < chunk.length; j++) {
        const { d } = chunk[j]!;
        const ticket = tickets[j];
        if (ticket?.status === 'ok') {
          await finish(d.id, 'sent', { providerId: ticket.id });
          sent++;
        } else {
          const code = ticket?.details?.error;
          if (code === 'DeviceNotRegistered' && d.token_id) await invalidateToken(d.token_id);
          if (code === 'MessageRateExceeded' && d.attempts < MAX_ATTEMPTS)
            await finish(d.id, 'queued', { error: ticket?.message, retryAt: backoff(d.attempts) });
          else {
            await finish(d.id, 'failed', {
              error: `${code ?? 'Error'}: ${ticket?.message ?? 'no ticket'}`,
            });
            failed++;
          }
        }
      }
    } catch (e) {
      for (const { d } of chunk) {
        if (d.attempts < MAX_ATTEMPTS)
          await finish(d.id, 'queued', {
            error: (e as Error).message,
            retryAt: backoff(d.attempts),
          });
        else {
          await finish(d.id, 'failed', { error: (e as Error).message });
          failed++;
        }
      }
    }
  }
  return { sent, failed, held };
}

async function invalidateToken(tokenId: string) {
  await withService(
    (tx) =>
      tx`update public.push_tokens set invalidated_at = coalesce(invalidated_at, now()) where id = ${tokenId}`,
  );
}

// ───────────────────────────── 5. push receipts ─────────────────────────────

/** Ask Expo whether sent pushes reached Apple/Google; turn off tokens for uninstalled apps. */
export async function checkPushReceipts(): Promise<{ delivered: number; failed: number }> {
  const t = now();
  const rows = await withService(
    (tx) => tx<{ id: string; provider_message_id: string; push_token_id: string | null }[]>`
      select id, provider_message_id, push_token_id from public.notification_deliveries
       where status = 'sent' and channel = 'push' and provider_message_id is not null
         and attempted_at <= ${new Date(t.getTime() - 15 * MIN)} and attempted_at > ${new Date(t.getTime() - 24 * HOUR)}
       order by attempted_at limit 1000`,
  );
  if (!rows.length) return { delivered: 0, failed: 0 };
  const receipts = await getPushReceipts(rows.map((r) => r.provider_message_id));
  let delivered = 0;
  let failed = 0;
  for (const r of rows) {
    const rec = receipts[r.provider_message_id];
    if (!rec) continue; // not ready yet
    if (rec.status === 'ok') {
      await withService(
        (tx) =>
          tx`update public.notification_deliveries set status = 'delivered', delivered_at = ${t} where id = ${r.id}`,
      );
      delivered++;
    } else {
      const code = rec.details?.error ?? 'Error';
      if (code === 'DeviceNotRegistered' && r.push_token_id) await invalidateToken(r.push_token_id);
      await withService(
        (tx) =>
          tx`update public.notification_deliveries set status = 'failed', error = ${`${code}: ${rec.message}`.slice(0, 500)} where id = ${r.id}`,
      );
      failed++;
    }
  }
  return { delivered, failed };
}

// ───────────────────────────── the cycle ─────────────────────────────

let cycle: Promise<NotificationCycleResult> | null = null;

export interface NotificationCycleResult {
  occurrencesCreated: number;
  notificationsCreated: number;
  markedNotLogged: number;
  followups: number;
  sent: number;
  failed: number;
  held: number;
  receipts: { delivered: number; failed: number } | { error: string };
}

/** One pass of the whole engine. Safe to call often; never runs twice at once in one process. */
export function runNotificationCycle(): Promise<NotificationCycleResult> {
  if (cycle) return cycle;
  cycle = (async () => {
    const occurrencesCreated = await materializeReminders();
    const notificationsCreated = await dispatchDue();
    const { marked, followups } = await detectUnanswered();
    const send = await sendQueuedDeliveries();
    const receipts = await checkPushReceipts().catch((e: Error) => ({ error: e.message }));
    return {
      occurrencesCreated,
      notificationsCreated,
      markedNotLogged: marked,
      followups,
      ...send,
      receipts,
    };
  })().finally(() => {
    cycle = null;
  });
  return cycle;
}
