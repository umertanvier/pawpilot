import { formatTimeOfDay, localParts } from '@pawpilot/shared';

/** Display helpers shared by server and client components (US English). */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const LONG_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const LONG_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function parts(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number) as [number, number, number];
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return { y, m, d, wd };
}

/** "Mon, Nov 16" (adds the year when it isn't `currentYear`). */
export function shortDate(iso: string, currentYear?: number): string {
  const { y, m, d, wd } = parts(iso);
  return `${DAYS[wd]}, ${MONTHS[m - 1]} ${d}${currentYear && y !== currentYear ? `, ${y}` : ''}`;
}

/** "Monday, November 16, 2026" */
export function longDate(iso: string): string {
  const { y, m, d, wd } = parts(iso);
  return `${LONG_DAYS[wd]}, ${LONG_MONTHS[m - 1]} ${d}, ${y}`;
}

export function monthTitle(iso: string): string {
  const { y, m } = parts(iso);
  return `${LONG_MONTHS[m - 1]} ${y}`;
}

export const weekdayShort = (i: number) => DAYS[i]!;
export const weekdayLong = (i: number) => LONG_DAYS[i]!;

/** Local time of an instant in a zone, "8:00 AM". */
export function timeIn(isoInstant: string, tz: string): string {
  return formatTimeOfDay(localParts(new Date(isoInstant), tz).time);
}

/** "Nov 16, 8:00 AM" in the zone. */
export function dateTimeIn(isoInstant: string, tz: string, currentYear?: number): string {
  const p = localParts(new Date(isoInstant), tz);
  return `${shortDate(p.date, currentYear)}, ${formatTimeOfDay(p.time)}`;
}

/** "3 minutes ago", "Yesterday", "Nov 3". */
export function relativeTime(isoInstant: string, now = new Date()): string {
  const diff = (now.getTime() - new Date(isoInstant).getTime()) / 1000;
  if (diff < 60) return 'Just now';
  if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} hr ago`;
  if (diff < 172800) return 'Yesterday';
  const d = new Date(isoInstant);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
}
