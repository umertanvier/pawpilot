import 'server-only';

/** The current time. Tests can move the clock to check schedules across days and DST changes. */
let fixed: Date | null = null;
export function now(): Date {
  return fixed ? new Date(fixed) : new Date();
}
export function setClockForTests(at: Date | null) {
  fixed = at;
}
