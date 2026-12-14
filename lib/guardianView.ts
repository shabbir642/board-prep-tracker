// Everything the Guardian sees about her, built in one place from plain records.
// His dashboard renders this from the records synced to his device; her Settings page renders the
// very same thing from her own records ("What my brother sees"), so the two can never drift apart.

import { CHAPTERS, shortTitle, type ChapterSeed } from "@/data/chapters";
import { CLAT_CHAPTER_IDS } from "@/data/clatLinks";
import { paperById } from "@/data/papers";
import { SUBJECTS, subjectById, type SubjectId } from "@/data/subjects";
import { activeChapters, atRisk, behindPlan, coverage } from "./coverage";
import { addDays, daysBetween, weekStart, type Day } from "./dates";
import type { HabitWeek } from "./habits";
import { hoursSeries, weekSummary, type DayHours, type WeekSummary } from "./stats";
import { computeStreak } from "./streak";
import type { ChapterProgress, ChapterStatus, DayLog, DrillAttempt, FocusSession, Nudge, PaperAttempt, PlanTask, Reflection, Settings, WeakFix, WeeklyReview } from "./types";

export interface GuardianData {
  today: Day;
  settings: Settings;
  dayLogs: DayLog[];
  /** Tasks she has acted on. Untouched plan tasks never leave her device. */
  tasks: PlanTask[];
  chapters: ChapterProgress[];
  papers: PaperAttempt[];
  drills: DrillAttempt[];
  focus: FocusSession[];
  weakFixes: WeakFix[];
  reviews: WeeklyReview[];
  /** Any reflections present. Only the ones she shared are ever shown. */
  reflections: Reflection[];
  nudges: Nudge[];
  /** Weekly mood and sleep averages, newest week first. Never day-level values. */
  habits: HabitWeek[];
}

export type Status = "starting" | "on_track" | "slightly_behind" | "needs_nudge";

export const STATUS_TEXT: Record<Status, string> = {
  starting: "Just getting started",
  on_track: "On track",
  slightly_behind: "Slightly behind",
  needs_nudge: "Needs a nudge",
};

export interface SubjectView {
  id: SubjectId;
  name: string;
  color: string;
  /** 0–100 */
  coverage: number;
  behind: string[];
  atRisk: string[];
  chapters: { id: string; title: string; status: ChapterStatus; confidence: number }[];
  papers: { date: Day; percent: number; label: string }[];
  target: number;
  drills: { date: Day; score: number }[];
}

export interface GuardianView {
  name: string;
  today: Day;
  daysToDeadline: number;
  daysToFirstExam: number;
  examDatesConfirmed: boolean;
  streak: number;
  lastActive?: Day;
  /** Null until she opens the app today. */
  todayPlan: { planned: number; done: number; partial: number } | null;
  status: Status;
  statusWhy: string;
  last7: { planned: number; done: number; partial: number; completion: number };
  week: WeekSummary;
  subjects: SubjectView[];
  hours: DayHours[];
  targetMinutesPerDay: number;
  habits: HabitWeek[];
  clatMinutes: number;
  sunday: { weekStart: Day; note: string; minutes: number; behind: string[] } | null;
  reflections: { id: string; date: Day; text: string; kind: Reflection["kind"] }[];
  nudges: { id: string; kind: Nudge["kind"]; message: string; chapter?: string; createdAt: number; seen: boolean; accepted?: boolean }[];
}

const live = <T extends { deleted?: boolean }>(xs: T[]) => xs.filter((x) => !x.deleted);
const nameOf = (c: ChapterSeed) => shortTitle(c);
const chapterName = (id: string) => {
  const c = CHAPTERS.find((x) => x.id === id);
  return c ? shortTitle(c) : id;
};

/** Days with any real study on them. */
/** By day, and within a day in the order she did them, so "latest" really is the latest. */
const oldestFirst = (a: { date: Day; updatedAt: number }, b: { date: Day; updatedAt: number }) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.updatedAt - b.updatedAt);

export function studiedDays(d: Pick<GuardianData, "dayLogs" | "focus" | "drills">): Set<Day> {
  const out = new Set<Day>();
  for (const l of live(d.dayLogs)) if (l.done + l.partial > 0 || (l.hoursReported ?? 0) > 0) out.add(l.date);
  for (const f of live(d.focus)) if (f.minutes >= 15) out.add(f.date);
  for (const x of live(d.drills)) out.add(x.date);
  return out;
}

/** On track / Slightly behind / Needs a nudge, from plan-vs-actual over the last 7 days. */
export function statusOf(logs: DayLog[], studiedDays: ReadonlySet<Day>, today: Day, since: Day, restDays: readonly Day[] = []): { status: Status; why: string; planned: number; done: number; partial: number; completion: number } {
  const from = addDays(today, -6) > since ? addDays(today, -6) : since;
  const window = live(logs).filter((l) => l.date >= from && l.date <= today);
  // Today isn't over: its still-open tasks don't count against her.
  const open = (l: DayLog) => (l.date === today ? Math.max(0, l.planned - l.done - l.partial - l.skipped) : 0);
  const planned = window.reduce((n, l) => n + l.planned - open(l), 0);
  const done = window.reduce((n, l) => n + l.done, 0);
  const partial = window.reduce((n, l) => n + l.partial, 0);
  const completion = planned ? Math.min(1, (done + partial * 0.5) / planned) : 0;
  const base = { planned, done, partial, completion };

  // Two full days with nothing at all (rest days aside) matters more than any percentage.
  const quiet = [1, 2].every((i) => {
    const d = addDays(today, -i);
    return d >= since && !restDays.includes(d) && !studiedDays.has(d);
  });
  if (quiet && !studiedDays.has(today)) return { ...base, status: "needs_nudge", why: "No study logged for two days." };
  if (planned === 0) return { ...base, status: "starting", why: "Not enough days yet to compare with the plan." };
  const pct = Math.round(completion * 100);
  const why = `${done} of ${planned} planned tasks done in the last 7 days${partial ? `, ${partial} partly` : ""} (${pct}%).`;
  if (completion >= 0.75) return { ...base, status: "on_track", why };
  if (completion >= 0.5) return { ...base, status: "slightly_behind", why };
  return { ...base, status: "needs_nudge", why };
}

export function buildGuardianView(d: GuardianData): GuardianView {
  const s = d.settings;
  const today = d.today;
  const rows = new Map(live(d.chapters).map((c) => [c.id, c]));
  const progress = (id: string): ChapterProgress => {
    const r = rows.get(id);
    if (r) return r;
    const c = CHAPTERS.find((x) => x.id === id);
    return { id, updatedAt: 0, status: "not_started", confidence: (c ? s.feltPrepared[c.subject] : 3) ?? 3, notes: "" };
  };
  const logs = live(d.dayLogs);
  const days = studiedDays(d);
  const streak = computeStreak(days, today, s.planStart);
  const st = statusOf(logs, days, today, s.planStart, s.restDays);
  const todayLog = logs.find((l) => l.date === today);
  const acted = live(d.tasks).filter((t) => t.status !== "todo");
  const papers = live(d.papers);
  const drills = live(d.drills);

  const ws = weekStart(today);
  const week = weekSummary({
    weekStart: ws,
    today,
    since: s.planStart,
    dayLogs: logs,
    tasks: acted,
    papers,
    chapters: CHAPTERS,
    progress,
    baseline: s.baseline,
    examDates: s.examDates,
    targetMinutesPerDay: Math.round(s.hoursPerDay * 60),
    targets: s.targets,
    openWeakFixes: live(d.weakFixes).filter((w) => !w.done).map((w) => w.chapterId),
    streak: streak.current,
    clatChapterIds: CLAT_CHAPTER_IDS,
    subjectName: (id) => subjectById(id).name,
    chapterName,
  });

  const behind = behindPlan(CHAPTERS, progress, s.baseline, today);
  const risk = atRisk(CHAPTERS, progress, s.examDates, today);

  const subjects: SubjectView[] = SUBJECTS.map((sub) => ({
    id: sub.id,
    name: sub.name,
    color: sub.color,
    coverage: Math.round(coverage(CHAPTERS, progress, sub.id) * 100),
    behind: behind.filter((c) => c.subject === sub.id).map(nameOf),
    atRisk: risk.filter((c) => c.subject === sub.id).map(nameOf),
    chapters: activeChapters(CHAPTERS, progress, sub.id).map((c) => ({ id: c.id, title: nameOf(c), status: progress(c.id).status, confidence: progress(c.id).confidence })),
    papers: papers
      .filter((p) => p.subject === sub.id && p.marks !== undefined && p.maxMarks > 0)
      .sort(oldestFirst)
      .map((p) => ({ date: p.date, percent: Math.round((p.marks! / p.maxMarks) * 100), label: paperById(p.paperId)?.label ?? p.paperId })),
    target: s.targets[sub.id],
    drills: drills
      .filter((x) => x.subject === sub.id)
      .sort(oldestFirst)
      .map((x) => ({ date: x.date, score: x.score })),
  }));

  // The Sunday card: this week's on a Sunday, otherwise the most recent one she wrote.
  const reviews = live(d.reviews).filter((r) => r.sundayNote?.trim()).sort((a, b) => (a.weekStart < b.weekStart ? 1 : -1));
  const isSunday = daysBetween(ws, today) === 6;
  const review = reviews.find((r) => r.weekStart === ws) ?? (isSunday ? undefined : reviews[0]);
  const sunday = review || isSunday
    ? { weekStart: review?.weekStart ?? ws, note: review?.sundayNote.trim() ?? "", minutes: week.minutes, behind: behind.map(nameOf) }
    : null;

  return {
    name: s.name,
    today,
    daysToDeadline: daysBetween(today, s.prepDeadline),
    daysToFirstExam: daysBetween(today, s.firstExam),
    examDatesConfirmed: s.examDatesConfirmed,
    streak: streak.current,
    lastActive: [...days].sort().at(-1),
    todayPlan: todayLog ? { planned: todayLog.planned, done: todayLog.done, partial: todayLog.partial } : null,
    status: st.status,
    statusWhy: st.why,
    last7: { planned: st.planned, done: st.done, partial: st.partial, completion: st.completion },
    week,
    subjects,
    hours: hoursSeries(logs, today, 14),
    targetMinutesPerDay: Math.round(s.hoursPerDay * 60),
    habits: d.habits,
    clatMinutes: week.clatMinutes,
    sunday,
    // The one rule that matters most here: an unshared reflection is never shown.
    reflections: live(d.reflections)
      .filter((r) => r.shared === true && r.text?.trim())
      .sort((a, b) => (a.date < b.date ? 1 : -1))
      .slice(0, 12)
      .map((r) => ({ id: r.id, date: r.date, text: r.text, kind: r.kind })),
    nudges: live(d.nudges)
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 10)
      .map((n) => ({ id: n.id, kind: n.kind, message: n.message, chapter: n.chapterId ? chapterName(n.chapterId) : undefined, createdAt: n.createdAt, seen: n.seenAt !== undefined, accepted: n.accepted })),
  };
}

/** Kind, never nagging. `{chapter}` style blanks are filled in by the screen. */
export const NUDGE_PRESETS = [
  "Proud of your streak!",
  "Saw your progress this week. Really well done.",
  "Tough day? Tomorrow is a fresh page. I'm with you.",
  "One small task today is enough. You've got this.",
  "Let's do one Geography chapter today?",
  "Want to talk through anything on Sunday?",
] as const;

export const NUDGE_MAX = 160;
