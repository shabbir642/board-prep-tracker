// Guardian alerts. Pure rules: the daily cron job gathers the facts, this decides whether one
// alert is worth raising today. At most one a day, each kind can be switched off, and the same
// thing is never repeated day after day.

import { addDays, daysBetween, formatShort, type Day } from "./dates";

export type AlertKind = "low_mood" | "no_activity" | "low_mock" | "behind_plan" | "test_waiting";

/** In order of importance: when several apply, the first one is the day's alert. */
export const ALERT_KINDS: { id: AlertKind; label: string; hint: string }[] = [
  { id: "low_mood", label: "Low mood for 3 days", hint: "A heads-up only. You never see her day-by-day mood." },
  { id: "no_activity", label: "No study for 2 days", hint: "Rest days she planned don't count." },
  { id: "low_mock", label: "Mock paper well under target", hint: "More than 15 points below her target." },
  { id: "behind_plan", label: "More than 30% behind for the week", hint: "From Wednesday on, once there is enough of the week to judge." },
  { id: "test_waiting", label: "A test is waiting for you", hint: "She has handed it in and it needs checking." },
];

export type AlertPrefs = Record<AlertKind, boolean>;
export const DEFAULT_ALERT_PREFS: AlertPrefs = { low_mood: true, no_activity: true, low_mock: true, behind_plan: true, test_waiting: true };

export function cleanPrefs(raw: unknown): AlertPrefs {
  const out = { ...DEFAULT_ALERT_PREFS };
  if (raw && typeof raw === "object") for (const k of ALERT_KINDS) if (typeof (raw as Record<string, unknown>)[k.id] === "boolean") out[k.id] = (raw as Record<string, boolean>)[k.id];
  return out;
}

export interface AlertFacts {
  today: Day;
  name: string;
  /** First day of her plan. Nothing before it counts. */
  since: Day;
  restDays: readonly Day[];
  studiedDays: ReadonlySet<Day>;
  /** This week so far, with today's still-open tasks left out. */
  week: { weekStart: Day; planned: number; done: number; partial: number };
  /** Low mood three days running. The only thing about her mood that leaves the server day-to-day. */
  lowMood: boolean;
  waitingTests: { id: string; title: string; day: Day }[];
  papers: { id: string; label: string; subject: string; date: Day; percent: number; target: number }[];
}

export interface Alert {
  kind: AlertKind;
  /** What it is about, so the same thing isn't raised twice. */
  key: string;
  title: string;
  body: string;
}

export interface SentAlert {
  kind: AlertKind;
  key: string;
  day: Day;
}

export const BEHIND_THRESHOLD = 0.7;
export const MOCK_GAP = 15;
/** The same alert about the same thing comes back only after this many days. */
export const REPEAT_AFTER_DAYS = 4;

/** Every alert that applies today, most important first. */
export function candidates(f: AlertFacts): Alert[] {
  const she = f.name || "She";
  const out: Alert[] = [];

  if (f.lowMood) {
    out.push({ kind: "low_mood", key: "mood", title: "A few low days in a row", body: `${she} has marked a low mood three days running. A kind word, with no study talk, may help more than anything today.` });
  }

  // Today and yesterday both silent. The job runs in the evening, so today is nearly over.
  const silent = [0, 1].every((i) => {
    const d = addDays(f.today, -i);
    return d >= f.since && !f.restDays.includes(d) && !f.studiedDays.has(d);
  });
  if (silent) {
    const last = [...f.studiedDays].filter((d) => d <= f.today).sort().at(-1);
    out.push({
      kind: "no_activity",
      key: `after:${last ?? "start"}`,
      title: "No study logged for two days",
      body: last ? `The last study she logged was on ${formatShort(last)}. Ask how she is before asking about the plan.` : "Nothing logged yet. A gentle question about how she is may help her start.",
    });
  }

  const low = f.papers
    .filter((p) => p.date >= addDays(f.today, -3) && p.date <= f.today && p.percent < p.target - MOCK_GAP)
    .sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  if (low) {
    out.push({ kind: "low_mock", key: low.id, title: `${low.subject} paper well under target`, body: `${low.label}: ${low.percent}% against a target of ${low.target}%. The weak chapters are already back in her plan. Ask her to show you what cost the most marks.` });
  }

  const w = f.week;
  const completion = w.planned ? (w.done + w.partial * 0.5) / w.planned : 1;
  if (daysBetween(w.weekStart, f.today) >= 2 && w.planned >= 5 && completion < BEHIND_THRESHOLD) {
    out.push({
      kind: "behind_plan",
      key: `week:${w.weekStart}`,
      title: "Behind the plan this week",
      body: `${w.done} of ${w.planned} planned tasks done so far this week (${Math.round(completion * 100)}%). The plan moves missed work forward by itself. Ask which part of the day is hardest.`,
    });
  }

  const waiting = [...f.waitingTests].sort((a, b) => (a.day < b.day ? -1 : 1))[0];
  if (waiting) {
    const more = f.waitingTests.length - 1;
    out.push({ kind: "test_waiting", key: waiting.id, title: "A test is waiting for you", body: `She handed in "${waiting.title}"${more > 0 ? ` and ${more} more` : ""}. She sees her marks only after you check and return it.` });
  }
  return out;
}

/** The one alert for today, or null. Nothing if one was already raised today. */
export function pickAlert(f: AlertFacts, prefs: AlertPrefs, sent: readonly SentAlert[]): Alert | null {
  if (sent.some((s) => s.day === f.today)) return null;
  const recent = (a: Alert) => sent.some((s) => s.kind === a.kind && s.key === a.key && daysBetween(s.day, f.today) < REPEAT_AFTER_DAYS);
  // A paper's score is news once; it never comes back.
  const once = (a: Alert) => a.kind === "low_mock" && sent.some((s) => s.kind === a.kind && s.key === a.key);
  return candidates(f).find((a) => prefs[a.kind] && !recent(a) && !once(a)) ?? null;
}
