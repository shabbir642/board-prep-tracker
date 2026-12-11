// Calendar export (.ics). A fully offline web app can't schedule Android notifications reliably,
// so reminders live in her Samsung or Google Calendar instead.

import { addDays, type Day } from "./dates";

const CRLF = "\r\n";

export function icsEscape(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Folds a content line at 75 octets, as RFC 5545 requires. */
export function fold(line: string): string {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out: string[] = [];
  let cur = "";
  let bytes = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    const limit = out.length === 0 ? 75 : 74;
    if (bytes + b > limit) {
      out.push(cur);
      cur = ch;
      bytes = b;
    } else {
      cur += ch;
      bytes += b;
    }
  }
  out.push(cur);
  return out.join(CRLF + " ");
}

const compact = (d: Day) => d.replace(/-/g, "");
const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");

const KOLKATA = [
  "BEGIN:VTIMEZONE",
  "TZID:Asia/Kolkata",
  "BEGIN:STANDARD",
  "DTSTART:19700101T000000",
  "TZOFFSETFROM:+0530",
  "TZOFFSETTO:+0530",
  "TZNAME:IST",
  "END:STANDARD",
  "END:VTIMEZONE",
];

function wrap(lines: string[]): string {
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Board Prep Tracker//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", ...lines, "END:VCALENDAR"].map(fold).join(CRLF) + CRLF;
}

export interface IcsDay {
  date: Day;
  /** One line per task, e.g. "History · Vijayanagara · First read (45 min)". */
  lines: string[];
  minutes: number;
}

/** One all-day event per study day, with the tasks in the description. Re-importing updates in place. */
export function planIcs(days: IcsDay[], now: number): string {
  const events: string[] = [];
  for (const d of days) {
    if (!d.lines.length) continue;
    const h = Math.floor(d.minutes / 60);
    const m = d.minutes % 60;
    const length = h ? `${h} h${m ? ` ${m} m` : ""}` : `${m} min`;
    events.push(
      "BEGIN:VEVENT",
      `UID:plan-${d.date}@board-prep-tracker`,
      `DTSTAMP:${stamp(now)}`,
      `DTSTART;VALUE=DATE:${compact(d.date)}`,
      `DTEND;VALUE=DATE:${compact(addDays(d.date, 1))}`,
      `SUMMARY:${icsEscape(`Study plan: ${d.lines.length} task${d.lines.length === 1 ? "" : "s"} (${length})`)}`,
      `DESCRIPTION:${icsEscape(d.lines.map((l) => `• ${l}`).join("\n"))}`,
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    );
  }
  return wrap(events);
}

/** A daily study reminder at a chosen India time, repeating until the last exam. */
export function reminderIcs(opts: { from: Day; until: Day; hour: number; minute: number; now: number }): string {
  const hh = String(opts.hour).padStart(2, "0");
  const mm = String(opts.minute).padStart(2, "0");
  const endMin = opts.hour * 60 + opts.minute + 15;
  const eh = String(Math.floor(endMin / 60) % 24).padStart(2, "0");
  const em = String(endMin % 60).padStart(2, "0");
  return wrap([
    ...KOLKATA,
    "BEGIN:VEVENT",
    "UID:daily-reminder@board-prep-tracker",
    `DTSTAMP:${stamp(opts.now)}`,
    `DTSTART;TZID=Asia/Kolkata:${compact(opts.from)}T${hh}${mm}00`,
    `DTEND;TZID=Asia/Kolkata:${compact(opts.from)}T${eh}${em}00`,
    `RRULE:FREQ=DAILY;UNTIL=${compact(opts.until)}T183000Z`,
    `SUMMARY:${icsEscape("Study time: open Board Prep")}`,
    `DESCRIPTION:${icsEscape("Open the app and start with the first task. Twenty minutes is enough to begin.")}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "DESCRIPTION:Study time",
    "TRIGGER:PT0M",
    "END:VALARM",
    "END:VEVENT",
  ]);
}

/** One all-day event per exam. */
export function examsIcs(exams: { subject: string; date: Day }[], now: number): string {
  const events: string[] = [];
  for (const e of exams) {
    events.push(
      "BEGIN:VEVENT",
      `UID:exam-${e.subject.toLowerCase().replace(/[^a-z]+/g, "-")}@board-prep-tracker`,
      `DTSTAMP:${stamp(now)}`,
      `DTSTART;VALUE=DATE:${compact(e.date)}`,
      `DTEND;VALUE=DATE:${compact(addDays(e.date, 1))}`,
      `SUMMARY:${icsEscape(`${e.subject} board exam (10:30 am)`)}`,
      "END:VEVENT",
    );
  }
  return wrap(events);
}
