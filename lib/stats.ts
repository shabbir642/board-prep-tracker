// Numbers behind the Progress page, the Sunday card and (later) the Guardian report.
// Pure functions over plain records, so the server can run the same code on synced rows.

import type { ChapterSeed } from "@/data/chapters";
import { SUBJECT_IDS, type SubjectId } from "@/data/subjects";
import { atRisk, behindPlan, activeChapters, type ProgressView } from "./coverage";
import { addDays, eachDay, type Day } from "./dates";
import { priorityScore, rankAll } from "./priority";
import type { DayLog, PaperAttempt, PlanTask, SkipReason } from "./types";

export interface DayHours {
  day: Day;
  bySubject: Partial<Record<SubjectId, number>>; // minutes
  /** Time she reported in the check-in beyond what tasks and the focus timer recorded. */
  other: number;
  total: number;
}

export function dayHours(day: Day, log?: Pick<DayLog, "minutesBySubject" | "hoursReported">): DayHours {
  const bySubject = log?.minutesBySubject ?? {};
  const tracked = Object.values(bySubject).reduce((n, m) => n + (m ?? 0), 0);
  const reported = Math.round((log?.hoursReported ?? 0) * 60);
  const total = Math.max(tracked, reported);
  return { day, bySubject, other: total - tracked, total };
}

/** One entry per day for the last n days, oldest first. */
export function hoursSeries(logs: DayLog[], today: Day, n = 14): DayHours[] {
  const by = new Map(logs.map((l) => [l.date, l]));
  return eachDay(addDays(today, -(n - 1)), today).map((d) => dayHours(d, by.get(d)));
}

export type WeekTask = Pick<PlanTask, "id" | "date" | "kind" | "status" | "subject" | "chapterId" | "skipReason" | "optional" | "minutes" | "minutesSpent">;

export interface WeekInput {
  weekStart: Day; // Monday
  today: Day;
  /** First day of her plan: days before it are not counted against her. */
  since: Day;
  dayLogs: DayLog[];
  /** Tasks she acted on (done, partly, skipped). */
  tasks: WeekTask[];
  papers: PaperAttempt[];
  chapters: ChapterSeed[];
  progress: (id: string) => ProgressView;
  baseline: Record<string, Day>;
  examDates: Record<SubjectId, Day>;
  targetMinutesPerDay: number;
  targets: Record<SubjectId, number>;
  openWeakFixes: string[]; // chapter ids
  streak: number;
  clatChapterIds: readonly string[];
  subjectName: (s: SubjectId) => string;
  chapterName: (id: string) => string;
}

export interface FocusPick {
  chapterId: string;
  subject: SubjectId;
  reason: "behind" | "at_risk" | "weak" | "priority";
}

export interface WeekSummary {
  weekStart: Day;
  weekEnd: Day;
  minutes: number;
  targetMinutes: number;
  minutesBySubject: Partial<Record<SubjectId, number>>;
  planned: number;
  done: number;
  partial: number;
  skipped: number;
  /** 0–1, plan vs actual for the days of the week so far. */
  completion: number;
  finishedChapters: string[]; // chapter ids first-read this week
  papers: { paperId: string; subject: SubjectId; percent?: number; belowTarget: boolean }[];
  behind: string[]; // chapter ids
  atRisk: string[];
  quietSubjects: SubjectId[];
  topSkipReason?: SkipReason;
  clatMinutes: number;
  wentWell: string[];
  slipped: string[];
  focus: FocusPick[];
  question: string;
}

const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} or ${xs.at(-1)}`);

const hm = (min: number) => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? (m ? `${h} h ${m} m` : `${h} h`) : `${m} min`;
};

const QUESTIONS = [
  "What worked this week that you want to repeat?",
  "Which chapter felt easier than you expected, and why?",
  "What is one thing you would change about how you study in the evening?",
  "Which answer are you most proud of writing this week?",
  "When did you feel most focused this week? What was different then?",
  "What is one small win from this week you almost forgot?",
];

export function weekSummary(i: WeekInput): WeekSummary {
  const weekEnd = addDays(i.weekStart, 6);
  const upto = i.today < weekEnd ? i.today : weekEnd;
  const inWeek = (d: Day) => d >= i.weekStart && d <= weekEnd;
  const logs = i.dayLogs.filter((l) => inWeek(l.date));
  const from = i.since > i.weekStart ? i.since : i.weekStart;
  const days = from <= upto ? eachDay(from, upto) : [];
  const byDay = new Map(logs.map((l) => [l.date, l]));

  const minutesBySubject: Partial<Record<SubjectId, number>> = {};
  let minutes = 0;
  for (const d of days) {
    const h = dayHours(d, byDay.get(d));
    minutes += h.total;
    for (const s of SUBJECT_IDS) if (h.bySubject[s]) minutesBySubject[s] = (minutesBySubject[s] ?? 0) + h.bySubject[s]!;
  }

  // Today isn't over, so its still-open tasks are not counted as left.
  const open = (l: DayLog) => (l.date === i.today ? Math.max(0, l.planned - l.done - l.partial - l.skipped) : 0);
  const planned = logs.reduce((n, l) => n + l.planned - open(l), 0);
  const done = logs.reduce((n, l) => n + l.done, 0);
  const partial = logs.reduce((n, l) => n + l.partial, 0);
  const skipped = logs.reduce((n, l) => n + l.skipped, 0);
  const completion = planned ? Math.min(1, (done + partial * 0.5) / planned) : 0;

  const acted = i.tasks.filter((t) => inWeek(t.date));
  const finishedChapters = [...new Set(acted.filter((t) => t.kind === "first_read" && t.status === "done" && t.chapterId).map((t) => t.chapterId!))];

  const reasons = new Map<SkipReason, number>();
  for (const t of acted) if (t.status === "skipped" && t.skipReason) reasons.set(t.skipReason, (reasons.get(t.skipReason) ?? 0) + 1);
  const topSkipReason = [...reasons.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];

  const papers = i.papers
    .filter((p) => !p.deleted && inWeek(p.date))
    .map((p) => {
      const percent = p.marks !== undefined && p.maxMarks ? Math.round((p.marks / p.maxMarks) * 100) : undefined;
      return { paperId: p.paperId, subject: p.subject, percent, belowTarget: percent !== undefined && percent < i.targets[p.subject] - 15 };
    });

  const behind = behindPlan(i.chapters, i.progress, i.baseline, i.today).map((c) => c.id);
  const risk = atRisk(i.chapters, i.progress, i.examDates, i.today).map((c) => c.id);

  // A subject is "quiet" when she has unfinished chapters in it and put no time in this week.
  const quietSubjects = days.length >= 4
    ? SUBJECT_IDS.filter((s) => !(minutesBySubject[s] ?? 0) && activeChapters(i.chapters, i.progress, s).some((c) => i.progress(c.id).status !== "confident"))
    : [];

  const clatIds = new Set(i.clatChapterIds);
  const clatMinutes = acted
    .filter((t) => (t.status === "done" || t.status === "partial") && (t.kind === "clat" || (t.chapterId && clatIds.has(t.chapterId))))
    .reduce((n, t) => n + (t.minutesSpent ?? (t.status === "done" ? t.minutes : Math.round(t.minutes / 2))), 0);

  // ----- what went well / what slipped -----
  const wentWell: string[] = [];
  if (done > 0) wentWell.push(`You finished ${done} of ${planned} planned tasks${partial ? ` and made a start on ${partial} more` : ""}.`);
  if (minutes > 0) wentWell.push(`${hm(minutes)} of study this week.`);
  if (finishedChapters.length) {
    const names = finishedChapters.slice(0, 4).map(i.chapterName).join(", ");
    wentWell.push(`First read done: ${names}${finishedChapters.length > 4 ? ` and ${finishedChapters.length - 4} more` : ""}.`);
  }
  const best = SUBJECT_IDS.filter((s) => minutesBySubject[s]).sort((a, b) => minutesBySubject[b]! - minutesBySubject[a]!)[0];
  if (best && Object.keys(minutesBySubject).length > 1) wentWell.push(`Most time went to ${i.subjectName(best)} (${hm(minutesBySubject[best]!)}).`);
  for (const p of papers) if (p.percent !== undefined && !p.belowTarget) wentWell.push(`${i.subjectName(p.subject)} paper: ${p.percent}%.`);
  if (i.streak >= 3) wentWell.push(`${i.streak}-day streak.`);
  if (!wentWell.length) wentWell.push("A quiet week. That happens. One small task tomorrow restarts things.");

  const slipped: string[] = [];
  if (planned > 0 && completion < 0.7 && planned - done - partial > 0) slipped.push(planned - done - partial === 1 ? "1 planned task was left. It has been moved forward, not lost." : `${planned - done - partial} planned tasks were left. They have been moved forward, not lost.`);
  if (quietSubjects.length) slipped.push(`No time on ${list(quietSubjects.map(i.subjectName))} this week.`);
  if (behind.length) slipped.push(`Behind the plan: ${behind.slice(0, 4).map(i.chapterName).join(", ")}${behind.length > 4 ? ` and ${behind.length - 4} more` : ""}.`);
  for (const p of papers) if (p.belowTarget) slipped.push(`${i.subjectName(p.subject)} paper came in at ${p.percent}%, well under your ${i.targets[p.subject]}% target. The weak chapters are in your plan.`);
  if (topSkipReason && skipped >= 3) {
    const why = { tired: "being too tired", hard: "the task feeling too hard", no_time: "running out of time", no_mood: "not feeling like it" }[topSkipReason];
    slipped.push(`Most skips were down to ${why}.`);
  }

  // ----- focus for next week -----
  const hidden = new Set(i.chapters.filter((c) => i.progress(c.id).hidden).map((c) => c.id));
  const ranks = rankAll(i.chapters, hidden);
  const weak = new Set(i.openWeakFixes);
  const behindSet = new Set(behind);
  const riskSet = new Set(risk);
  const scored = activeChapters(i.chapters, i.progress)
    .filter((c) => i.progress(c.id).status !== "confident" && c.kind !== "skill")
    .map((c) => {
      const base = priorityScore(ranks.get(c.id)?.weight ?? 1, i.progress(c.id).confidence);
      const reason: FocusPick["reason"] = riskSet.has(c.id) ? "at_risk" : behindSet.has(c.id) ? "behind" : weak.has(c.id) ? "weak" : "priority";
      const boost = reason === "at_risk" ? 1.6 : reason === "behind" ? 1.4 : reason === "weak" ? 1.3 : 1;
      return { c, reason, score: base * boost };
    })
    // A chapter at risk before its exam always leads; the rest go by score.
    .sort((a, b) => Number(b.reason === "at_risk") - Number(a.reason === "at_risk") || b.score - a.score || (a.c.id < b.c.id ? -1 : 1));
  // At most two chapters from one subject, so the focus isn't all one book.
  const focus: FocusPick[] = [];
  const perSubject = new Map<SubjectId, number>();
  for (const x of scored) {
    if (focus.length === 3) break;
    if ((perSubject.get(x.c.subject) ?? 0) >= 2) continue;
    perSubject.set(x.c.subject, (perSubject.get(x.c.subject) ?? 0) + 1);
    focus.push({ chapterId: x.c.id, subject: x.c.subject, reason: x.reason });
  }

  // ----- one question for her -----
  let question: string;
  if (quietSubjects.length) question = `What is one small thing that would make ${i.subjectName(quietSubjects[0])} easier to start?`;
  else if (skipped >= 3 && topSkipReason === "tired") question = "When in the day do you have the most energy? Could the hardest task go there?";
  else if (skipped >= 3 && topSkipReason === "hard") question = "Which task felt too hard this week? What is the smallest first step into it?";
  else if (skipped >= 3 && topSkipReason === "no_time") question = "What took your study time this week? Is there one thing you can move?";
  else {
    const n = Math.abs(Math.floor(Date.UTC(+i.weekStart.slice(0, 4), +i.weekStart.slice(5, 7) - 1, +i.weekStart.slice(8, 10)) / (7 * 86_400_000)));
    question = QUESTIONS[n % QUESTIONS.length];
  }

  return {
    weekStart: i.weekStart,
    weekEnd,
    minutes,
    targetMinutes: i.targetMinutesPerDay * days.length,
    minutesBySubject,
    planned,
    done,
    partial,
    skipped,
    completion,
    finishedChapters,
    papers,
    behind,
    atRisk: risk,
    quietSubjects,
    topSkipReason,
    clatMinutes,
    wentWell,
    slipped,
    focus,
    question,
  };
}

export const FOCUS_REASON: Record<FocusPick["reason"], string> = {
  at_risk: "low confidence, exam close",
  behind: "behind the plan",
  weak: "cost marks in a paper",
  priority: "high weightage",
};
