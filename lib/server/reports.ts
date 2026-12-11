// Weekly reports and alerts: gathered, decided and saved on the server by the cron jobs, and read
// back by the Guardian's Reports page. Everything is built from what a Guardian may see, plus two
// things worked out here from her private check-ins: weekly averages and the "three low days" flag.

import { paperById } from "@/data/papers";
import { subjectById } from "@/data/subjects";
import { cleanPrefs, pickAlert, type Alert, type AlertFacts, type AlertKind, type AlertPrefs, type SentAlert } from "@/lib/alerts";
import { lowMoodStreak } from "@/lib/burnout";
import { addDays, daysBetween, istDay, weekStart as weekStartOf, type Day } from "@/lib/dates";
import { studiedDays, type GuardianData } from "@/lib/guardianView";
import { weeklyHabits, type HabitEntry } from "@/lib/habits";
import { buildReport, type ReportTest, type WeeklyReport } from "@/lib/report";
import { settingsFromRows } from "@/lib/settingsModel";
import { finalScore, type TestView } from "@/lib/testModel";
import type { Db } from "./db";
import { readAll } from "./sync";
import { viewFor } from "./tests";

type Rows = Record<string, unknown>[];

/** Everything the Guardian view is built from, as of `today`, with weekly habit averages only. */
async function gather(db: Db, studentId: string, today: Day): Promise<{ data: GuardianData; tests: TestView[]; checkins: HabitEntry[] }> {
  const r = await readAll(db, studentId, "guardian", ["settings", "dayLogs", "tasks", "chapters", "papers", "drills", "focus", "weakFixes", "reviews", "reflections", "nudges"]);
  const mine = await readAll(db, studentId, "student", ["checkins"]);
  const checkins = mine.checkins as unknown as HabitEntry[];
  const as = <K extends keyof GuardianData>(t: string) => r[t] as unknown as GuardianData[K];
  const data: GuardianData = {
    today,
    settings: settingsFromRows(r.settings as unknown as { id: string; value?: unknown; deleted?: boolean }[]),
    dayLogs: as<"dayLogs">("dayLogs"),
    tasks: as<"tasks">("tasks"),
    chapters: as<"chapters">("chapters"),
    papers: as<"papers">("papers"),
    drills: as<"drills">("drills"),
    focus: as<"focus">("focus"),
    weakFixes: as<"weakFixes">("weakFixes"),
    reviews: as<"reviews">("reviews"),
    reflections: as<"reflections">("reflections"),
    nudges: as<"nudges">("nudges"),
    habits: weeklyHabits(checkins, today, 12),
  };
  const t = await db.execute({ sql: "SELECT * FROM tests WHERE student_id = ? AND is_template = 0", args: [studentId] });
  const tests = (t.rows as unknown as Rows).map((row) => viewFor("guardian", row)).filter((x): x is TestView => !!x);
  return { data, tests, checkins };
}

function reportTests(tests: TestView[]): ReportTest[] {
  return tests
    .filter((t) => (t.status === "submitted" || t.status === "returned") && t.submittedAt)
    .map((t) => {
      const day = istDay(t.submittedAt!);
      if (t.status !== "returned") return { title: t.spec.title, subject: t.spec.subject, day, max: finalScore(t).max };
      const s = finalScore(t);
      return { title: t.spec.title, subject: t.spec.subject, day, marks: s.marks, max: s.max, percent: s.percent };
    });
}

/** Builds and saves the report for one week (a Monday). Building it again replaces it. */
export async function generateReport(db: Db, studentId: string, weekStart: Day, now = Date.now()): Promise<WeeklyReport> {
  const { data, tests } = await gather(db, studentId, istDay(now));
  const report = buildReport(data, reportTests(tests), weekStart, now);
  await db.execute({
    sql: "INSERT INTO reports (student_id, week_start, data, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (student_id, week_start) DO UPDATE SET data = excluded.data, created_at = excluded.created_at",
    args: [studentId, weekStart, JSON.stringify(report), now],
  });
  return report;
}

/** The week a scheduled run reports on: this week on a Sunday, otherwise the week that just ended. */
export function weekToReport(today: Day): Day {
  const ws = weekStartOf(today);
  return daysBetween(ws, today) === 6 ? ws : addDays(ws, -7);
}

export async function listReports(db: Db, studentId: string): Promise<WeeklyReport[]> {
  const r = await db.execute({ sql: "SELECT data FROM reports WHERE student_id = ? ORDER BY week_start DESC LIMIT 60", args: [studentId] });
  return r.rows.map((row) => JSON.parse(String(row.data)) as WeeklyReport);
}

export async function getPrefs(db: Db, studentId: string): Promise<AlertPrefs> {
  const r = await db.execute({ sql: "SELECT data FROM guardian_prefs WHERE student_id = ?", args: [studentId] });
  try {
    return cleanPrefs(r.rows[0] ? JSON.parse(String(r.rows[0].data)) : null);
  } catch {
    return cleanPrefs(null);
  }
}

export async function setPrefs(db: Db, studentId: string, raw: unknown, now = Date.now()): Promise<AlertPrefs> {
  const prefs = cleanPrefs(raw);
  await db.execute({
    sql: "INSERT INTO guardian_prefs (student_id, data, updated_at) VALUES (?, ?, ?) ON CONFLICT (student_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at",
    args: [studentId, JSON.stringify(prefs), now],
  });
  return prefs;
}

export interface SavedAlert extends Alert {
  day: Day;
  createdAt: number;
  seen: boolean;
}

export async function listAlerts(db: Db, studentId: string, limit = 30): Promise<SavedAlert[]> {
  const r = await db.execute({ sql: "SELECT day, kind, key, title, body, created_at, seen_at FROM alerts WHERE student_id = ? ORDER BY day DESC LIMIT ?", args: [studentId, limit] });
  return r.rows.map((row) => ({ day: String(row.day), kind: String(row.kind) as AlertKind, key: String(row.key), title: String(row.title), body: String(row.body), createdAt: Number(row.created_at), seen: row.seen_at !== null }));
}

export async function markAlertSeen(db: Db, studentId: string, day: string, now = Date.now()): Promise<void> {
  await db.execute({ sql: "UPDATE alerts SET seen_at = ? WHERE student_id = ? AND day = ? AND seen_at IS NULL", args: [now, studentId, day] });
}

/** The facts the alert rules need, for one student today. */
export async function alertFacts(db: Db, studentId: string, today: Day): Promise<AlertFacts> {
  const { data, tests, checkins } = await gather(db, studentId, today);
  const s = data.settings;
  const ws = weekStartOf(today);
  const from = s.planStart > ws ? s.planStart : ws;
  const logs = data.dayLogs.filter((l) => !l.deleted && l.date >= from && l.date <= today);
  // The job runs in the evening, so today's unfinished tasks do count.
  const week = { weekStart: ws, planned: logs.reduce((n, l) => n + l.planned, 0), done: logs.reduce((n, l) => n + l.done, 0), partial: logs.reduce((n, l) => n + l.partial, 0) };
  return {
    today,
    name: s.name,
    since: s.planStart,
    restDays: s.restDays,
    studiedDays: studiedDays(data),
    week,
    lowMood: lowMoodStreak(checkins.filter((c) => !c.deleted), today),
    waitingTests: tests.filter((t) => t.status === "submitted" && t.submittedAt).map((t) => ({ id: t.id, title: t.spec.title, day: istDay(t.submittedAt!) })),
    papers: data.papers
      .filter((p) => !p.deleted && p.marks !== undefined && p.maxMarks > 0)
      .map((p) => ({ id: p.id, label: paperById(p.paperId)?.label ?? p.paperId, subject: subjectById(p.subject).name, date: p.date, percent: Math.round((p.marks! / p.maxMarks) * 100), target: s.targets[p.subject] })),
  };
}

/** Raises today's alert for one student, if any rule applies and it is switched on. */
export async function runAlerts(db: Db, studentId: string, now = Date.now()): Promise<Alert | null> {
  const today = istDay(now);
  const sentRows = await db.execute({ sql: "SELECT day, kind, key FROM alerts WHERE student_id = ? AND day >= ?", args: [studentId, addDays(today, -120)] });
  const sent: SentAlert[] = sentRows.rows.map((r) => ({ day: String(r.day), kind: String(r.kind) as AlertKind, key: String(r.key) }));
  const alert = pickAlert(await alertFacts(db, studentId, today), await getPrefs(db, studentId), sent);
  if (!alert) return null;
  const r = await db.execute({
    sql: "INSERT INTO alerts (student_id, day, kind, key, title, body, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (student_id, day) DO NOTHING",
    args: [studentId, today, alert.kind, alert.key, alert.title, alert.body, now],
  });
  return r.rowsAffected ? alert : null;
}

export async function studentIds(db: Db): Promise<string[]> {
  const r = await db.execute("SELECT id FROM students");
  return r.rows.map((row) => String(row.id));
}
