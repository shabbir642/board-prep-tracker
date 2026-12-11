// All study dates are plain "YYYY-MM-DD" strings in India time, so a day never shifts with the
// device clock's timezone or with daylight-saving rules elsewhere.

export type Day = string; // "YYYY-MM-DD"

const IST_OFFSET_MIN = 330;
const MS_DAY = 86_400_000;

/** The calendar day in India for a given instant. */
export function istDay(at: Date | number = Date.now()): Day {
  const ms = (typeof at === "number" ? at : at.getTime()) + IST_OFFSET_MIN * 60_000;
  return new Date(ms).toISOString().slice(0, 10);
}

function toUtcMs(day: Day): number {
  const [y, m, d] = day.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

export function addDays(day: Day, n: number): Day {
  return new Date(toUtcMs(day) + n * MS_DAY).toISOString().slice(0, 10);
}

/** Whole days from a to b (positive when b is later). */
export function daysBetween(a: Day, b: Day): number {
  return Math.round((toUtcMs(b) - toUtcMs(a)) / MS_DAY);
}

/** 0 = Sunday … 6 = Saturday. */
export function weekday(day: Day): number {
  return new Date(toUtcMs(day)).getUTCDay();
}

/** Monday that starts the week containing this day. */
export function weekStart(day: Day): Day {
  const wd = weekday(day);
  return addDays(day, wd === 0 ? -6 : 1 - wd);
}

export function eachDay(from: Day, to: Day): Day[] {
  const out: Day[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

export function minDay(a: Day, b: Day): Day {
  return a <= b ? a : b;
}
export function maxDay(a: Day, b: Day): Day {
  return a >= b ? a : b;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "Thu 25 Feb" */
export function formatDay(day: Day, withYear = false): string {
  const [y, m, d] = day.split("-").map(Number);
  return `${WEEKDAYS[weekday(day)]} ${d} ${MONTHS[m - 1]}${withYear ? ` ${y}` : ""}`;
}

/** "25 Feb" */
export function formatShort(day: Day): string {
  const [, m, d] = day.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]}`;
}

export function isValidDay(s: unknown): s is Day {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const ms = toUtcMs(s);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === s;
}

/** Instant (ms) of a given clock time in India on a day, e.g. 10:30 on exam day. */
export function istInstant(day: Day, hour: number, minute = 0): number {
  return toUtcMs(day) + (hour * 60 + minute - IST_OFFSET_MIN) * 60_000;
}

/** Current time in ms. Event handlers use this so components stay free of direct clock reads. */
export function nowMs(): number {
  return Date.now();
}
