/**
 * Scheduling engine (Phase 4): turns "8:00 AM and 8:00 PM every day in America/Chicago" into exact
 * moments in time, correctly across daylight-saving changes.
 *
 * Rules (documented in DECISIONS.md D-052):
 *  • Schedules live in LOCAL wall-clock time + an IANA time zone, never as fixed UTC offsets.
 *  • A local time that doesn't exist (spring forward, e.g. 2:30 AM on March 8, 2026 in New York)
 *    moves forward by the gap (→ 3:30 AM).
 *  • A local time that happens twice (fall back, e.g. 1:30 AM on November 1, 2026) uses the FIRST one.
 *  • Monthly on the 29th–31st uses the last day of shorter months; yearly on Feb 29 uses Feb 28.
 */

export type Freq = 'daily' | 'weekly' | 'monthly' | 'yearly';

export interface Recurrence {
  freq: Freq;
  /** Every N days/weeks/months/years. */
  interval: number;
  /** Weekly only: 0 = Sunday … 6 = Saturday. Empty/undefined = the start date's weekday. */
  byWeekday?: number[];
  /** Last local date (inclusive), YYYY-MM-DD. */
  until?: string | null;
  /** Stop after this many dates. */
  count?: number | null;
}

const DAY_MS = 86_400_000;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isIsoDate(s: string): boolean {
  const m = s.match(ISO_DATE);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!));
  return (
    d.getUTCFullYear() === +m[1]! && d.getUTCMonth() === +m[2]! - 1 && d.getUTCDate() === +m[3]!
  );
}
export function isTimeOfDay(s: string): boolean {
  return HHMM.test(s);
}

const dayNumber = (iso: string) => {
  const m = iso.match(ISO_DATE)!;
  return Math.round(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!) / DAY_MS);
};
const fromDayNumber = (n: number) => new Date(n * DAY_MS).toISOString().slice(0, 10);
export const addDays = (iso: string, days: number) => fromDayNumber(dayNumber(iso) + days);
export const weekdayOf = (iso: string) => new Date(dayNumber(iso) * DAY_MS).getUTCDay();
export const daysBetween = (a: string, b: string) => dayNumber(b) - dayNumber(a);

function lastDayOfMonth(y: number, m0: number): number {
  return new Date(Date.UTC(y, m0 + 1, 0)).getUTCDate();
}

// ── Time zones ──────────────────────────────────────────────────────────────
const fmtCache = new Map<string, Intl.DateTimeFormat>();
function fmt(tz: string) {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    fmtCache.set(tz, f);
  }
  return f;
}

/** The local wall-clock parts of an instant in a zone. */
export function localParts(at: Date, tz: string): { date: string; time: string; weekday: number } {
  const parts = fmt(tz).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  const date = `${get('year')}-${get('month')}-${get('day')}`;
  const hour = get('hour') === '24' ? '00' : get('hour');
  return { date, time: `${hour}:${get('minute')}`, weekday: weekdayOf(date) };
}

/** Minutes the zone is ahead of UTC at that instant (e.g. -300 for New York in winter). */
export function offsetMinutes(tz: string, utcMs: number): number {
  const parts = fmt(tz).formatToParts(new Date(utcMs));
  const get = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const hour = get('hour') === 24 ? 0 : get('hour');
  const asUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    hour,
    get('minute'),
    get('second'),
  );
  return Math.round((asUtc - Math.floor(utcMs / 1000) * 1000) / 60000);
}

/** Local date + time in a zone → the exact instant. DST rules described at the top of this file. */
export function zonedTimeToUtc(date: string, time: string, tz: string): Date {
  const [y, mo, d] = date.split('-').map(Number) as [number, number, number];
  const [hh, mm] = time.split(':').map(Number) as [number, number];
  const wall = Date.UTC(y, mo - 1, d, hh, mm);
  const before = offsetMinutes(tz, wall - DAY_MS);
  const after = offsetMinutes(tz, wall + DAY_MS);
  const candidates = [...new Set([before, after])]
    .map((o) => wall - o * 60000)
    .filter((u) => offsetMinutes(tz, u) * 60000 + u === wall)
    .sort((a, b) => a - b);
  if (candidates.length) return new Date(candidates[0]!); // ambiguous → first occurrence
  // Doesn't exist (spring-forward gap): keep the earlier offset, which lands after the gap.
  return new Date(wall - before * 60000);
}

// ── Recurrence text (stored in the database) ────────────────────────────────
const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

export function toRRule(r: Recurrence): string {
  const parts = [`FREQ=${r.freq.toUpperCase()}`, `INTERVAL=${Math.max(1, Math.floor(r.interval))}`];
  if (r.freq === 'weekly' && r.byWeekday?.length)
    parts.push(
      `BYDAY=${[...new Set(r.byWeekday)]
        .sort()
        .map((d) => BYDAY[d])
        .join(',')}`,
    );
  if (r.until) parts.push(`UNTIL=${r.until.replace(/-/g, '')}`);
  if (r.count) parts.push(`COUNT=${r.count}`);
  return parts.join(';');
}

export function parseRRule(text: string | null | undefined): Recurrence | null {
  if (!text) return null;
  const kv = Object.fromEntries(
    text.split(';').map((p) => {
      const [k, v] = p.split('=');
      return [k!.trim().toUpperCase(), (v ?? '').trim().toUpperCase()];
    }),
  );
  const freq = (kv.FREQ ?? '').toLowerCase() as Freq;
  if (!['daily', 'weekly', 'monthly', 'yearly'].includes(freq)) return null;
  const interval = Math.min(Math.max(Number(kv.INTERVAL ?? '1') || 1, 1), 366);
  const byWeekday = kv.BYDAY
    ? kv.BYDAY.split(',')
        .map((d) => BYDAY.indexOf(d))
        .filter((d) => d >= 0)
    : undefined;
  const until =
    kv.UNTIL && /^\d{8}$/.test(kv.UNTIL)
      ? `${kv.UNTIL.slice(0, 4)}-${kv.UNTIL.slice(4, 6)}-${kv.UNTIL.slice(6, 8)}`
      : null;
  const count = kv.COUNT ? Math.max(1, Number(kv.COUNT) || 1) : null;
  return { freq, interval, byWeekday, until, count };
}

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** "Every day", "Every 2 weeks on Mon, Thu", "Every month on the 14th", "Once". */
export function describeRecurrence(r: Recurrence | null, startDate?: string): string {
  if (!r) return 'Once';
  const n = r.interval;
  const unit = { daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year' }[r.freq];
  let s = n === 1 ? `Every ${unit}` : `Every ${n} ${unit}s`;
  if (r.freq === 'weekly') {
    const days = r.byWeekday?.length ? r.byWeekday : startDate ? [weekdayOf(startDate)] : [];
    if (days.length)
      s += ` on ${[...days]
        .sort()
        .map((d) => WEEKDAY_SHORT[d])
        .join(', ')}`;
  }
  if (r.freq === 'monthly' && startDate) s += ` on day ${Number(startDate.slice(8))}`;
  if (r.until) s += `, until ${r.until}`;
  if (r.count) s += `, ${r.count} times`;
  return s;
}

// ── Expansion ───────────────────────────────────────────────────────────────
/** Local dates of a series, in order, from `startDate`, limited to [fromDate, toDate]. */
export function expandDates(
  startDate: string,
  rule: Recurrence | null,
  fromDate: string,
  toDate: string,
  max = 2000,
): string[] {
  const out: string[] = [];
  const end = rule?.until && rule.until < toDate ? rule.until : toDate;
  if (!rule) return startDate >= fromDate && startDate <= end ? [startDate] : [];
  const interval = Math.max(1, rule.interval);
  let produced = 0; // counts every date of the series (for COUNT), including ones before fromDate
  const take = (d: string) => {
    produced++;
    if (rule.count && produced > rule.count) return false;
    if (d >= fromDate && d <= end) out.push(d);
    return out.length < max;
  };
  if (rule.freq === 'daily') {
    let k = 0;
    if (!rule.count && fromDate > startDate)
      k = Math.max(0, Math.floor(daysBetween(startDate, fromDate) / interval));
    produced = k;
    for (let d = addDays(startDate, k * interval); d <= end; d = addDays(d, interval))
      if (!take(d)) break;
    return out;
  }
  if (rule.freq === 'weekly') {
    const days = (
      rule.byWeekday?.length ? [...new Set(rule.byWeekday)] : [weekdayOf(startDate)]
    ).sort();
    const weekStart = addDays(startDate, -weekdayOf(startDate));
    let w = 0;
    if (!rule.count && fromDate > startDate)
      w = Math.max(0, Math.floor(daysBetween(weekStart, fromDate) / 7 / interval) - 1);
    for (let ws = addDays(weekStart, w * 7 * interval); ws <= end; ws = addDays(ws, 7 * interval)) {
      for (const wd of days) {
        const d = addDays(ws, wd);
        if (d < startDate) continue;
        if (d > end) return out;
        if (!take(d)) return out;
      }
    }
    return out;
  }
  const [sy, sm, sd] = startDate.split('-').map(Number) as [number, number, number];
  for (let i = 0; ; i++) {
    let y = sy;
    let m0 = sm - 1;
    if (rule.freq === 'monthly') {
      const t = m0 + i * interval;
      y = sy + Math.floor(t / 12);
      m0 = ((t % 12) + 12) % 12;
    } else y = sy + i * interval;
    const day = Math.min(sd, lastDayOfMonth(y, m0));
    const d = `${y}-${String(m0 + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    if (d > end) break;
    if (!take(d)) break;
  }
  return out;
}

export interface Occurrence {
  /** Local date and time (in the schedule's zone). */
  date: string;
  time: string;
  /** The exact instant. */
  at: Date;
}

/**
 * Every occurrence of a schedule between two instants. `times` are local times of day
 * (several = several doses per day). `exclude` holds ISO instants that were removed.
 */
export function expandOccurrences(opts: {
  startDate: string;
  times: string[];
  timezone: string;
  rule: Recurrence | null;
  from: Date;
  to: Date;
  exclude?: Iterable<string>;
  max?: number;
}): Occurrence[] {
  const from = localParts(new Date(opts.from.getTime() - DAY_MS), opts.timezone).date;
  const to = localParts(new Date(opts.to.getTime() + DAY_MS), opts.timezone).date;
  const skip = new Set([...(opts.exclude ?? [])].map((x) => new Date(x).toISOString()));
  const times = [...new Set(opts.times)].sort();
  const out: Occurrence[] = [];
  for (const date of expandDates(opts.startDate, opts.rule, from, to, opts.max ?? 2000)) {
    for (const time of times) {
      const at = zonedTimeToUtc(date, time, opts.timezone);
      if (at < opts.from || at > opts.to || skip.has(at.toISOString())) continue;
      out.push({ date, time, at });
      if (out.length >= (opts.max ?? 2000)) return out;
    }
  }
  return out;
}

/** "8:00 AM" from "08:00". */
export function formatTimeOfDay(t: string): string {
  const [h, m] = t.split(':').map(Number) as [number, number];
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${ampm}`;
}

/** Is the local time `now` (HH:MM) inside quiet hours that may cross midnight? */
export function inQuietHours(now: string, start: string | null, end: string | null): boolean {
  if (!start || !end || start === end) return false;
  return start < end ? now >= start && now < end : now >= start || now < end;
}

/** The next instant when quiet hours end, in the user's zone. */
export function quietHoursEnd(at: Date, tz: string, end: string): Date {
  const { date, time } = localParts(at, tz);
  const day = time < end ? date : addDays(date, 1);
  return zonedTimeToUtc(day, end, tz);
}
