import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import {
  AppError,
  DEFAULT_CHANNEL_PREFS,
  addDays,
  calendarQuerySchema,
  localParts,
  type CalendarFeedDto,
  type ChannelPrefs,
  type NotificationCategory,
  type NotificationDto,
  type NotificationPrefsDto,
  type OccurrenceStatus,
  type PushDeviceDto,
} from '@pawpilot/shared';
import type { z } from 'zod';
import type {
  notificationListSchema,
  notificationPrefsSchema,
  pushTokenSchema,
} from '@pawpilot/shared';
import type { AuthContext } from '../auth';
import { now } from '../clock';
import { withService, withUser } from '../db';
import { emailConfigured, env } from '../env';
import { getCalendar } from './calendar';

// ───────────────────────────── notification center ─────────────────────────────

type NRow = {
  id: string;
  category: NotificationCategory;
  title: string;
  body: string;
  deep_link: string | null;
  occurrence_id: string | null;
  read_at: Date | null;
  archived_at: Date | null;
  created_at: Date;
  reminder_id: string | null;
  scheduled_for: Date | null;
  occ_status: OccurrenceStatus | null;
  source_type: string | null;
  can_complete: boolean | null;
};

const iso = (d: Date | null) => (d ? new Date(d).toISOString() : null);

function toDto(r: NRow): NotificationDto {
  return {
    id: r.id,
    category: r.category,
    title: r.title,
    body: r.body,
    deepLink: r.deep_link,
    occurrenceId: r.occurrence_id,
    occurrence:
      r.reminder_id && r.scheduled_for && r.occ_status
        ? {
            reminderId: r.reminder_id,
            scheduledFor: new Date(r.scheduled_for).toISOString(),
            status: r.occ_status,
            sourceType: r.source_type ?? 'custom',
            canComplete: Boolean(r.can_complete),
          }
        : null,
    readAt: iso(r.read_at),
    archivedAt: iso(r.archived_at),
    createdAt: new Date(r.created_at).toISOString(),
  };
}

export async function listNotifications(
  ctx: AuthContext,
  q: z.output<typeof notificationListSchema>,
): Promise<{ items: NotificationDto[]; unread: number; nextBefore: string | null }> {
  return withUser(ctx, async (tx) => {
    const rows = await tx<NRow[]>`
      select n.id, n.category, n.title, n.body, n.deep_link, n.occurrence_id, n.read_at, n.archived_at, n.created_at,
             o.reminder_id, o.scheduled_for, o.status as occ_status, r.source_type,
             case when r.id is null then null else public.pp_can_household_item(r.household_id, r.pet_id, 'complete_tasks') end as can_complete
        from public.notifications n
        left join public.reminder_occurrences o on o.id = n.occurrence_id
        left join public.reminders r on r.id = o.reminder_id
       where n.user_id = ${ctx.userId}
         ${q.filter === 'archived' ? tx`and n.archived_at is not null` : tx`and n.archived_at is null`}
         ${q.filter === 'unread' ? tx`and n.read_at is null` : tx``}
         ${q.before ? tx`and n.created_at < ${new Date(q.before)}` : tx``}
       order by n.created_at desc
       limit ${q.limit + 1}`;
    const [{ count }] = (await tx`
      select count(*)::int as count from public.notifications
       where user_id = ${ctx.userId} and read_at is null and archived_at is null`) as unknown as [
      { count: number },
    ];
    const more = rows.length > q.limit;
    const page = rows.slice(0, q.limit);
    return {
      items: page.map(toDto),
      unread: count,
      nextBefore: more ? new Date(page[page.length - 1]!.created_at).toISOString() : null,
    };
  });
}

export async function unreadCount(ctx: AuthContext): Promise<number> {
  return withUser(ctx, async (tx) => {
    const [r] = await tx<{ count: number }[]>`
      select count(*)::int as count from public.notifications
       where user_id = ${ctx.userId} and read_at is null and archived_at is null`;
    return r?.count ?? 0;
  });
}

export async function markNotifications(
  ctx: AuthContext,
  input: { ids?: string[]; all?: boolean; action: 'read' | 'unread' | 'archive' | 'unarchive' },
): Promise<{ updated: number }> {
  if (!input.all && !input.ids?.length)
    throw new AppError('VALIDATION_FAILED', 'Choose at least one notification.');
  return withUser(ctx, async (tx) => {
    const target = input.all
      ? tx`user_id = ${ctx.userId}`
      : tx`user_id = ${ctx.userId} and id = any(${input.ids!})`;
    const set =
      input.action === 'read'
        ? tx`read_at = coalesce(read_at, now())`
        : input.action === 'unread'
          ? tx`read_at = null`
          : input.action === 'archive'
            ? tx`archived_at = coalesce(archived_at, now()), read_at = coalesce(read_at, now())`
            : tx`archived_at = null`;
    const res = await tx`update public.notifications set ${set} where ${target}`;
    return { updated: res.count };
  });
}

// ───────────────────────────── preferences ─────────────────────────────

export async function getPrefs(ctx: AuthContext): Promise<NotificationPrefsDto> {
  return withUser(ctx, async (tx) => {
    const [p] = await tx<
      { timezone: string }[]
    >`select timezone from public.profiles where id = ${ctx.userId}`;
    const [r] = await tx<
      {
        channels: Partial<ChannelPrefs>;
        quiet_hours_start: string | null;
        quiet_hours_end: string | null;
        quiet_hours_bypass: NotificationCategory[] | string;
        missed_followup_minutes: number;
      }[]
    >`select channels, quiet_hours_start::text, quiet_hours_end::text, quiet_hours_bypass, missed_followup_minutes
        from public.user_notification_preferences where user_id = ${ctx.userId}`;
    const channels = { ...DEFAULT_CHANNEL_PREFS };
    for (const k of Object.keys(channels) as NotificationCategory[]) {
      const stored = r?.channels?.[k];
      if (stored) channels[k] = { ...channels[k], ...stored };
    }
    const bypass = r
      ? Array.isArray(r.quiet_hours_bypass)
        ? r.quiet_hours_bypass
        : (String(r.quiet_hours_bypass)
            .replace(/[{}"]/g, '')
            .split(',')
            .filter(Boolean) as NotificationCategory[])
      : (['medication'] as NotificationCategory[]);
    return {
      channels,
      quietHoursStart: r?.quiet_hours_start?.slice(0, 5) ?? null,
      quietHoursEnd: r?.quiet_hours_end?.slice(0, 5) ?? null,
      quietHoursBypass: bypass,
      missedFollowupMinutes: r?.missed_followup_minutes ?? 60,
      timezone: p?.timezone ?? 'America/New_York',
      emailConfigured: emailConfigured(),
      pushConfigured: true,
    };
  });
}

export async function updatePrefs(
  ctx: AuthContext,
  patch: z.output<typeof notificationPrefsSchema>,
): Promise<NotificationPrefsDto> {
  const cur = await getPrefs(ctx);
  const channels = { ...cur.channels };
  for (const [k, v] of Object.entries(patch.channels ?? {}) as [
    NotificationCategory,
    { push: boolean; email: boolean },
  ][]) {
    channels[k] = v;
  }
  // Important account alerts can't be switched off entirely.
  if (!channels.account.push && !channels.account.email)
    channels.account = { ...channels.account, push: true };
  const qs = patch.quietHoursStart === undefined ? cur.quietHoursStart : patch.quietHoursStart;
  const qe = patch.quietHoursEnd === undefined ? cur.quietHoursEnd : patch.quietHoursEnd;
  const row = {
    user_id: ctx.userId,
    channels: channels as unknown as Record<string, unknown>,
    quiet_hours_start: qs,
    quiet_hours_end: qe,
    quiet_hours_bypass: patch.quietHoursBypass ?? cur.quietHoursBypass,
    missed_followup_minutes: patch.missedFollowupMinutes ?? cur.missedFollowupMinutes,
  };
  await withUser(ctx, async (tx) => {
    await tx`
      insert into public.user_notification_preferences (user_id, channels, quiet_hours_start, quiet_hours_end, quiet_hours_bypass, missed_followup_minutes)
      values (${row.user_id}, ${tx.json(row.channels as never)}, ${row.quiet_hours_start}, ${row.quiet_hours_end},
              ${row.quiet_hours_bypass}::public.pp_notification_category[], ${row.missed_followup_minutes})
      on conflict (user_id) do update set
        channels = excluded.channels, quiet_hours_start = excluded.quiet_hours_start, quiet_hours_end = excluded.quiet_hours_end,
        quiet_hours_bypass = excluded.quiet_hours_bypass, missed_followup_minutes = excluded.missed_followup_minutes`;
  });
  return getPrefs(ctx);
}

// ───────────────────────────── push devices ─────────────────────────────

export async function registerPushToken(
  ctx: AuthContext,
  input: z.output<typeof pushTokenSchema>,
): Promise<PushDeviceDto> {
  // A phone's token moves to whoever is signed in on it now (server-side, since the old row may belong to someone else).
  const [r] = await withService(
    (tx) => tx<
      {
        id: string;
        platform: 'ios' | 'android';
        device_name: string | null;
        last_seen_at: Date;
        invalidated_at: Date | null;
      }[]
    >`
      insert into public.push_tokens (user_id, expo_push_token, platform, device_name, app_version, last_seen_at)
      values (${ctx.userId}, ${input.token}, ${input.platform}, ${input.deviceName ?? null}, ${input.appVersion ?? null}, now())
      on conflict (expo_push_token) do update set
        user_id = excluded.user_id, platform = excluded.platform, device_name = excluded.device_name,
        app_version = excluded.app_version, last_seen_at = now(), invalidated_at = null
      returning id, platform, device_name, last_seen_at, invalidated_at`,
  );
  return {
    id: r!.id,
    platform: r!.platform,
    deviceName: r!.device_name,
    lastSeenAt: new Date(r!.last_seen_at).toISOString(),
    active: !r!.invalidated_at,
  };
}

export async function unregisterPushToken(
  ctx: AuthContext,
  input: { token?: string; id?: string },
) {
  await withUser(ctx, (tx) =>
    input.id
      ? tx`delete from public.push_tokens where id = ${input.id} and user_id = ${ctx.userId}`
      : tx`delete from public.push_tokens where expo_push_token = ${input.token ?? ''} and user_id = ${ctx.userId}`,
  );
}

export async function listDevices(ctx: AuthContext): Promise<PushDeviceDto[]> {
  return withUser(ctx, async (tx) => {
    const rows = await tx<
      {
        id: string;
        platform: 'ios' | 'android';
        device_name: string | null;
        last_seen_at: Date;
        invalidated_at: Date | null;
      }[]
    >`
      select id, platform, device_name, last_seen_at, invalidated_at from public.push_tokens
       where user_id = ${ctx.userId} order by last_seen_at desc`;
    return rows.map((r) => ({
      id: r.id,
      platform: r.platform,
      deviceName: r.device_name,
      lastSeenAt: new Date(r.last_seen_at).toISOString(),
      active: !r.invalidated_at,
    }));
  });
}

// ───────────────────────────── private calendar link (ICS) ─────────────────────────────

const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');

export async function listFeeds(ctx: AuthContext): Promise<CalendarFeedDto[]> {
  return withUser(ctx, async (tx) => {
    const rows = await tx<
      { id: string; household_id: string; created_at: Date; last_accessed_at: Date | null }[]
    >`
      select id, household_id, created_at, last_accessed_at from public.calendar_feeds
       where user_id = ${ctx.userId} and revoked_at is null order by created_at desc`;
    return rows.map((r) => ({
      id: r.id,
      householdId: r.household_id,
      createdAt: new Date(r.created_at).toISOString(),
      lastAccessedAt: iso(r.last_accessed_at),
    }));
  });
}

/** Make a new private link (and switch off any older one for that household). The link is shown once. */
export async function createFeed(ctx: AuthContext, householdId: string): Promise<CalendarFeedDto> {
  const token = randomBytes(32).toString('base64url');
  const row = await withUser(ctx, async (tx) => {
    const [m] =
      await tx`select 1 from public.household_members where household_id = ${householdId} and user_id = ${ctx.userId} and status = 'active'`;
    if (!m) throw new AppError('NOT_FOUND', 'We couldn’t find that household.');
    await tx`update public.calendar_feeds set revoked_at = now() where user_id = ${ctx.userId} and household_id = ${householdId} and revoked_at is null`;
    const [r] = await tx<{ id: string; created_at: Date }[]>`
      insert into public.calendar_feeds (user_id, household_id, token_hash) values (${ctx.userId}, ${householdId}, ${hashToken(token)})
      returning id, created_at`;
    return r!;
  });
  return {
    id: row.id,
    householdId,
    createdAt: new Date(row.created_at).toISOString(),
    lastAccessedAt: null,
    url: `${env.appBaseUrl}/api/v1/calendar/feed/${token}`,
  };
}

export async function revokeFeed(ctx: AuthContext, id: string) {
  const res = await withUser(
    ctx,
    (tx) =>
      tx`update public.calendar_feeds set revoked_at = now() where id = ${id} and user_id = ${ctx.userId} and revoked_at is null`,
  );
  if (!res.count) throw new AppError('NOT_FOUND', 'That calendar link was already turned off.');
}

function icsEscape(s: string): string {
  return s
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/** Fold to 75 octets per RFC 5545 §3.1 (without splitting a UTF-8 character). */
function fold(line: string): string {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out: string[] = [];
  let cur = '';
  let curLen = 0;
  for (const ch of line) {
    const len = enc.encode(ch).length;
    const max = out.length ? 74 : 75;
    if (curLen + len > max) {
      out.push(cur);
      cur = '';
      curLen = 0;
    }
    cur += ch;
    curLen += len;
  }
  out.push(cur);
  return out.join('\r\n ');
}

const icsUtc = (d: Date) =>
  d
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');

/** The calendar file a calendar app subscribes to. Read-only; 2 weeks back to ~11 weeks ahead. */
export async function calendarFeed(token: string): Promise<string> {
  if (!/^[A-Za-z0-9_-]{30,100}$/.test(token)) throw new AppError('NOT_FOUND');
  const [feed] = await withService(
    (tx) => tx<
      { id: string; user_id: string; household_id: string; email: string; timezone: string }[]
    >`
      select f.id, f.user_id, f.household_id, p.email::text as email, h.timezone
        from public.calendar_feeds f
        join public.profiles p on p.id = f.user_id and p.deactivated_at is null
        join public.households h on h.id = f.household_id
        join public.household_members m on m.household_id = f.household_id and m.user_id = f.user_id and m.status = 'active'
       where f.token_hash = ${hashToken(token)} and f.revoked_at is null`,
  );
  if (!feed) throw new AppError('NOT_FOUND');
  await withService(
    (tx) => tx`update public.calendar_feeds set last_accessed_at = now() where id = ${feed.id}`,
  );

  const today = localParts(now(), feed.timezone).date;
  const ctx: AuthContext = { userId: feed.user_id, email: feed.email, via: 'bearer' };
  const items = await getCalendar(
    ctx,
    calendarQuerySchema.parse({
      from: new Date(`${addDays(today, -14)}T00:00:00Z`).toISOString(),
      to: new Date(`${addDays(today, 77)}T00:00:00Z`).toISOString(),
      status: 'all',
    }),
  );
  const stamp = icsUtc(now());
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//PawPilot//Pet care calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:PawPilot',
    `X-WR-TIMEZONE:${feed.timezone}`,
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
  ];
  for (const it of items) {
    if (it.status === 'cancelled') continue;
    const start = new Date(it.start);
    const summary =
      it.petName && !it.title.includes(it.petName) ? `${it.title} — ${it.petName}` : it.title;
    lines.push(
      'BEGIN:VEVENT',
      `UID:${it.key.replace(/[^A-Za-z0-9:._-]/g, '')}@pawpilot`,
      `DTSTAMP:${stamp}`,
    );
    if (it.allDay) {
      lines.push(
        `DTSTART;VALUE=DATE:${it.localDate.replace(/-/g, '')}`,
        `DTEND;VALUE=DATE:${addDays(it.localDate, 1).replace(/-/g, '')}`,
      );
    } else {
      const end = it.end ? new Date(it.end) : new Date(start.getTime() + 15 * 60_000);
      lines.push(`DTSTART:${icsUtc(start)}`, `DTEND:${icsUtc(end)}`);
    }
    lines.push(`SUMMARY:${icsEscape(summary)}`);
    if (it.subtitle) lines.push(`DESCRIPTION:${icsEscape(it.subtitle)}`);
    lines.push(`URL:${env.appBaseUrl}/calendar?date=${it.localDate}`, 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
