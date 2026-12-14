"use client";

// Everything she can do, in one place. Each action updates the store, then rebuilds the plan so
// Today always reflects what is actually left.

import { CHAPTERS, chapterById, shortTitle } from "@/data/chapters";
import { CLAT_CHAPTER_IDS } from "@/data/clatLinks";
import { subjectById, type SubjectId } from "@/data/subjects";
import { addDays, istDay, weekStart, type Day } from "./dates";
import { baseId, generatePlan, phaseOf, reflow, type HistoryTask, type PendingTest, type PlanConfig, type PlanInput, type PlanWarning } from "./planner";
import { LOW_DRILL_SCORE, rubricScore } from "./drills";
import { getSettings, setSetting } from "./settings";
import type { WeekInput } from "./stats";
import { computeStreak } from "./streak";
import { all, blobPut, dropLocal, get, localGet, localSet, put, putMany } from "./store";
import { STATUS_ORDER, type ChapterProgress, type ChapterStatus, type DayLog, type DrillRubric, type PlanTask, type SkipReason } from "./types";

export function uid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function today(): Day {
  return istDay(Date.now());
}

// ---------- chapters ----------

export function progressOf(chapterId: string): ChapterProgress {
  const stored = get("chapters", chapterId);
  if (stored) return stored;
  const c = chapterById(chapterId);
  const felt = c ? getSettings().feltPrepared[c.subject] : 3;
  return { id: chapterId, updatedAt: 0, status: "not_started", confidence: felt ?? 3, notes: "" };
}

export function saveProgress(chapterId: string, patch: Partial<ChapterProgress>, opts: { replan?: boolean } = {}): void {
  const cur = progressOf(chapterId);
  const next: ChapterProgress = { ...cur, ...patch, id: chapterId };
  next.confidence = Math.max(1, Math.min(5, Math.round(next.confidence)));
  if (next.status !== "not_started" && !next.readOn) next.readOn = today();
  if (next.status === "not_started") next.readOn = undefined;
  put("chapters", next);
  if (opts.replan !== false) replan();
}

function raiseStatus(chapterId: string, to: ChapterStatus): void {
  const cur = progressOf(chapterId);
  if (STATUS_ORDER.indexOf(cur.status) >= STATUS_ORDER.indexOf(to)) return;
  saveProgress(chapterId, { status: to }, { replan: false });
}

/** Low scores pull confidence down a step so the chapter gets more revision slots. */
export function nudgeConfidence(chapterId: string, delta: number): void {
  const cur = progressOf(chapterId);
  saveProgress(chapterId, { confidence: cur.confidence + delta }, { replan: false });
}

export function addWeakFix(chapterId: string, source: "paper" | "drill" | "test"): void {
  const open = all("weakFixes").find((w) => w.chapterId === chapterId && !w.done);
  if (open) return;
  put("weakFixes", { id: uid(), updatedAt: 0, chapterId, since: today(), source });
}

// ---------- plan ----------

export function planConfig(): PlanConfig {
  const s = getSettings();
  return {
    planStart: s.planStart,
    prepDeadline: s.prepDeadline,
    firstExam: s.firstExam,
    examDates: s.examDates,
    hoursPerDay: s.hoursPerDay,
    mocksPerSubject: s.mocksPerSubject,
    lightDays: s.lightDays,
    clat: s.clat,
  };
}

export function buildPlanInput(day: Day, behind: boolean): PlanInput {
  const s = getSettings();
  const tasks = all("tasks");
  const progress: PlanInput["progress"] = {};
  for (const c of CHAPTERS) {
    const p = progressOf(c.id);
    progress[c.id] = { status: p.status, confidence: p.confidence, hidden: p.hidden, lowPriority: p.lowPriority, readOn: p.readOn };
  }
  const history: HistoryTask[] = tasks
    .filter((t) => t.status !== "todo")
    .map((t) => ({
      id: t.id,
      date: t.date,
      kind: t.kind,
      status: t.status,
      chapterId: t.chapterId,
      paperId: t.paperId,
      subject: t.subject,
      optional: t.optional,
      minutes: t.minutes,
      minutesSpent: t.minutesSpent,
    }));
  const papers = all("papers");
  const writingAttempts: Record<string, number> = {};
  for (const c of all("checklist")) if (c.kind === "writing") writingAttempts[c.key] = c.count;
  return {
    today: day,
    config: { ...planConfig(), clat: s.clat },
    chapters: CHAPTERS,
    progress,
    history,
    attemptedPapers: papers.filter((p) => p.status !== "todo").map((p) => p.paperId),
    checkedPapers: papers.filter((p) => p.status === "checked").map((p) => p.paperId),
    pendingTests: localGet<PendingTest[]>("pendingTests", NO_TESTS),
    weakFixes: all("weakFixes").filter((w) => !w.done).map((w) => ({ id: w.id, chapterId: w.chapterId, since: w.since })),
    writingAttempts,
    behind,
    clatChapterIds: CLAT_CHAPTER_IDS,
    focusChapters: acceptedFocus(day),
  };
}

/** Focus chapters she accepted from her Guardian in the last two weeks. */
export function acceptedFocus(day: Day): string[] {
  const from = addDays(day, -14);
  return all("nudges")
    .filter((n) => n.kind === "focus_suggestion" && n.accepted && n.chapterId && n.seenAt !== undefined && istDay(n.seenAt) >= from)
    .map((n) => n.chapterId!);
}

// ---------- messages from her Guardian ----------

/** Marks a nudge as seen. For a focus suggestion, "accepted" moves that chapter to the front of her plan. */
export function answerNudge(id: string, accepted?: boolean): void {
  const n = get("nudges", id);
  if (!n) return;
  put("nudges", { ...n, seenAt: Date.now(), ...(accepted === undefined ? {} : { accepted }) });
  if (n.kind === "focus_suggestion") replan();
}
const NO_TESTS: PendingTest[] = [];

const countable = (t: PlanTask) => !t.optional && t.kind !== "exam";

function sameTask(a: PlanTask, b: PlanTask): boolean {
  return (
    a.date === b.date &&
    a.order === b.order &&
    a.minutes === b.minutes &&
    a.action === b.action &&
    a.status === b.status &&
    a.movedFrom === b.movedFrom &&
    a.label === b.label &&
    a.subject === b.subject &&
    a.chapterId === b.chapterId
  );
}

function writeDayLog(day: Day, tasks: PlanTask[], extra: Partial<DayLog> = {}): void {
  const mine = tasks.filter((t) => t.date === day && countable(t));
  const minutesBySubject: Partial<Record<SubjectId, number>> = {};
  const addMin = (s: SubjectId | undefined, m: number) => {
    if (s && m > 0) minutesBySubject[s] = (minutesBySubject[s] ?? 0) + m;
  };
  for (const t of tasks.filter((x) => x.date === day)) {
    if (t.status === "done") addMin(t.subject, t.minutesSpent ?? t.minutes);
    if (t.status === "partial") addMin(t.subject, t.minutesSpent ?? Math.round(t.minutes / 2));
  }
  // Focus time on a task that is finished is already counted through the task itself.
  const settled = new Set(tasks.filter((t) => t.status === "done" || t.status === "partial").map((t) => t.id));
  for (const f of all("focus")) if (f.date === day && !(f.taskId && settled.has(f.taskId))) addMin(f.subject, f.minutes);
  const cur = get("dayLogs", day);
  const next: DayLog = {
    id: day,
    updatedAt: cur?.updatedAt ?? 0,
    date: day,
    planned: mine.length,
    plannedMinutes: mine.reduce((n, t) => n + t.minutes, 0),
    done: mine.filter((t) => t.status === "done").length,
    partial: mine.filter((t) => t.status === "partial").length,
    skipped: mine.filter((t) => t.status === "skipped").length,
    minutesBySubject,
    hoursReported: cur?.hoursReported,
    restDay: cur?.restDay,
    lighter: getSettings().lightDays.includes(day) || undefined,
    ...extra,
  };
  if (cur && JSON.stringify({ ...cur, updatedAt: 0 }) === JSON.stringify({ ...next, updatedAt: 0 })) return;
  put("dayLogs", next);
}

export interface PlanNotice {
  day: Day;
  moved: number;
  movedToToday: number;
}

/**
 * Rebuilds the plan from her current state and merges it into the stored tasks.
 * "rebaseline" also freezes the first-planned dates used for "chapters behind plan".
 */
export function replan(mode: "reflow" | "rebaseline" = "reflow"): void {
  const s = getSettings();
  if (!s.onboarded) return;
  const day = today();
  const stored = all("tasks");

  // Record what was planned on days she missed, before those tasks move forward.
  const missedDays = new Set(stored.filter((t) => t.status === "todo" && t.date < day && countable(t)).map((t) => t.date));
  for (const d of missedDays) writeDayLog(d, stored);

  const behindKey = `behind:${day}`;
  const behind = localGet<boolean>(behindKey, false) || stored.some((t) => t.status === "todo" && t.date < day && countable(t) && t.kind !== "drill");
  if (behind && !localGet<boolean>(behindKey, false)) localSet(behindKey, true);

  const input = buildPlanInput(day, behind);
  const fresh = generatePlan(input);
  const merged = reflow(stored, fresh.tasks, day, Date.now());

  const prev = new Map(stored.map((t) => [t.id, t]));
  const changed = merged.tasks.filter((t) => {
    const p = prev.get(t.id);
    return !p || !sameTask(p, t);
  });
  const keepIds = new Set(merged.tasks.map((t) => t.id));
  const gone = stored.filter((t) => !keepIds.has(t.id)).map((t) => t.id);
  if (changed.length) putMany("tasks", changed, { sync: false, keepStamp: true });
  if (gone.length) dropLocal("tasks", gone);

  if (merged.moved > 0) localSet("planNotice", { day, moved: merged.moved, movedToToday: merged.movedToToday } satisfies PlanNotice);
  localSet("planWarnings", fresh.warnings);

  if (mode === "rebaseline" || !Object.keys(s.baseline).length) {
    const baseline: Record<string, Day> = {};
    for (const t of fresh.tasks) {
      if (t.kind === "first_read" || t.kind === "practise" || t.kind === "mock") baseline[baseId(t.id)] = t.date;
    }
    setSetting("baseline", baseline);
    setSetting("baselineAt", day);
  }

  writeDayLog(day, all("tasks"));
}

export function planWarnings(): PlanWarning[] {
  return localGet<PlanWarning[]>("planWarnings", NO_WARNINGS);
}
const NO_WARNINGS: PlanWarning[] = [];

// ---------- task actions ----------

function applyCompletion(t: PlanTask): void {
  if (t.chapterId) {
    if (t.kind === "first_read") raiseStatus(t.chapterId, "read");
    if (t.kind === "revise") raiseStatus(t.chapterId, "revised");
    if (t.kind === "practise") raiseStatus(t.chapterId, "practised");
  }
  if (t.kind === "weak_fix") {
    const id = baseId(t.id).replace(/^fix:/, "");
    const w = get("weakFixes", id);
    if (w) put("weakFixes", { ...w, done: true });
  }
  if (t.kind === "writing" && t.label && t.id.startsWith("write:")) bumpChecklist("writing", t.label, "english");
  if (t.kind === "reading" && t.id.startsWith("readp:")) bumpChecklist("reading", weekStart(today()), "english", "Unseen passages");
  if (t.kind === "numericals" && t.label && t.id.startsWith("num:")) bumpChecklist("numericals", t.label, "economics");
}

export function bumpChecklist(kind: "writing" | "reading" | "numericals", key: string, subject: SubjectId, label = key, by = 1): void {
  const id = `${kind}:${key}`;
  const cur = get("checklist", id);
  const count = Math.max(0, (cur?.count ?? 0) + by);
  put("checklist", { id, updatedAt: 0, kind, subject, key, label, count, done: kind === "writing" ? count >= 3 : false, date: today() });
}

export function completeTask(id: string, minutesSpent?: number): void {
  const t = get("tasks", id);
  if (!t) return;
  const timed = focusMinutesFor(id);
  // Work done ahead of its planned day (a test attempted early) belongs to the day she did it.
  const date = t.date > today() ? today() : t.date;
  put("tasks", { ...t, date, status: "done", doneAt: Date.now(), minutesSpent: minutesSpent ?? t.minutesSpent ?? (timed || undefined), skipReason: undefined });
  applyCompletion(t);
  replan();
}

export function partialTask(id: string, minutesSpent?: number): void {
  const t = get("tasks", id);
  if (!t) return;
  put("tasks", { ...t, status: "partial", doneAt: Date.now(), minutesSpent: minutesSpent ?? (focusMinutesFor(id) || Math.round(t.minutes / 2)), skipReason: undefined });
  replan();
}

export function skipTask(id: string, reason: SkipReason): void {
  const t = get("tasks", id);
  if (!t) return;
  put("tasks", { ...t, status: "skipped", doneAt: Date.now(), skipReason: reason });
  replan();
}

export function undoTask(id: string): void {
  const t = get("tasks", id);
  if (!t || t.status === "todo") return;
  if (t.status === "done" && t.kind === "first_read" && t.chapterId && progressOf(t.chapterId).status === "read") {
    saveProgress(t.chapterId, { status: "not_started" }, { replan: false });
  }
  if (t.status === "done") undoCompletion(t);
  put("tasks", { ...t, status: "todo", doneAt: undefined, minutesSpent: undefined, skipReason: undefined });
  replan();
}

/** Takes back what applyCompletion did, so an undone task is really back on her list. */
function undoCompletion(t: PlanTask): void {
  if (t.kind === "weak_fix") {
    const w = get("weakFixes", baseId(t.id).replace(/^fix:/, ""));
    if (w?.done) put("weakFixes", { ...w, done: false });
  }
  if (t.kind === "writing" && t.label && t.id.startsWith("write:")) bumpChecklist("writing", t.label, "english", t.label, -1);
  if (t.kind === "reading" && t.id.startsWith("readp:")) bumpChecklist("reading", weekStart(t.doneAt ? istDay(t.doneAt) : today()), "english", "Unseen passages", -1);
  if (t.kind === "numericals" && t.label && t.id.startsWith("num:")) bumpChecklist("numericals", t.label, "economics", t.label, -1);
}

// ---------- check-in ----------

export interface CheckinInput {
  hours?: number;
  mood?: number;
  sleepAt?: string;
  wakeAt?: string;
  hard?: string;
  shareHard?: boolean;
}

export function saveCheckin(day: Day, c: CheckinInput): void {
  put("checkins", { id: day, updatedAt: 0, date: day, mood: c.mood, sleepAt: c.sleepAt, wakeAt: c.wakeAt });
  if (c.hard !== undefined) {
    const id = `hard:${day}`;
    if (c.hard.trim()) put("reflections", { id, updatedAt: 0, date: day, kind: "hard_today", text: c.hard.trim(), shared: !!c.shareHard });
    else if (get("reflections", id)) put("reflections", { ...get("reflections", id)!, deleted: true });
  }
  writeDayLog(day, all("tasks"), { hoursReported: c.hours });
}

// ---------- lighter day, rest day ----------

export function acceptLighterDay(): void {
  const s = getSettings();
  const day = today();
  if (!s.lightDays.includes(day)) setSetting("lightDays", [...s.lightDays.filter((d) => d >= addDays(day, -30)), day]);
  localSet(`lighter:${day}`, "accepted");
  replan();
}

export function declineLighterDay(): void {
  localSet(`lighter:${today()}`, "declined");
}

// ---------- onboarding and settings ----------

export function finishOnboarding(): void {
  // Her plan starts the day she sets up. Days before it must never count as missed days, in her
  // streak or in what the Guardian is told.
  if (today() > getSettings().planStart) setSetting("planStart", today());
  setSetting("onboarded", true);
  // Settings writes are synchronous in memory, so the plan can be built straight away.
  replan("rebaseline");
}

export function resetPlan(): void {
  dropLocal(
    "tasks",
    all("tasks").filter((t) => t.status === "todo").map((t) => t.id),
  );
  replan("rebaseline");
}

export function currentPhase(day: Day = today()) {
  return phaseOf(day, planConfig());
}

/** Studied days, for the streak: any task done or partly done, focus time, or hours reported. */
export function studiedDays(): Set<Day> {
  const out = new Set<Day>();
  for (const l of all("dayLogs")) {
    if (l.done + l.partial > 0 || (l.hoursReported ?? 0) > 0) out.add(l.date);
  }
  for (const f of all("focus")) if (f.minutes >= 15) out.add(f.date);
  for (const d of all("drills")) out.add(d.date);
  return out;
}

// ---------- past papers ----------

export interface PaperLog {
  paperId: string;
  subject: SubjectId;
  maxMarks: number;
  status: "attempted" | "checked";
  marks?: number;
  minutesTaken?: number;
  weakChapters: string[];
  skills?: import("./types").ClatSkills;
}

/** Records a paper attempt and feeds weak chapters back into confidence and the plan. */
export function logPaper(a: PaperLog): void {
  const prev = get("papers", a.paperId);
  const fresh = a.weakChapters.filter((id) => !(prev?.weakChapters ?? []).includes(id));
  put("papers", {
    id: a.paperId,
    updatedAt: 0,
    paperId: a.paperId,
    subject: a.subject,
    date: prev?.date ?? today(),
    status: a.status,
    marks: a.marks,
    maxMarks: a.maxMarks,
    minutesTaken: a.minutesTaken,
    weakChapters: a.weakChapters,
    skills: a.skills,
  });
  for (const id of fresh) {
    nudgeConfidence(id, -1);
    addWeakFix(id, "paper");
  }
  const now = Date.now();
  for (const t of all("tasks")) {
    if (t.paperId !== a.paperId || t.status !== "todo") continue;
    if (t.kind === "mock" || (t.kind === "check_paper" && a.status === "checked")) {
      put("tasks", { ...t, status: "done", doneAt: now, minutesSpent: t.kind === "mock" ? a.minutesTaken : undefined });
    }
  }
  replan();
}

export function removePaperLog(paperId: string): void {
  if (get("papers", paperId)) put("papers", { ...get("papers", paperId)!, deleted: true });
  replan();
}

// ---------- focus timer ----------

/** Minutes of focus-timer time logged against a task. */
export function focusMinutesFor(taskId: string): number {
  return all("focus").filter((f) => f.taskId === taskId).reduce((n, f) => n + f.minutes, 0);
}

export function logFocus(minutes: number, startedAt: number, taskId?: string, subject?: SubjectId): void {
  if (minutes < 1) return;
  const task = taskId ? get("tasks", taskId) : undefined;
  put("focus", { id: uid(), updatedAt: 0, date: today(), taskId, subject: task?.subject ?? subject, minutes: Math.round(minutes), startedAt });
  writeDayLog(today(), all("tasks"));
}

// ---------- weekly review ----------

export function weekInput(ws: Day, day: Day = today()): WeekInput {
  const s = getSettings();
  const since = s.planStart;
  return {
    weekStart: ws,
    today: day,
    since,
    dayLogs: all("dayLogs"),
    tasks: all("tasks").filter((t) => t.status !== "todo"),
    papers: all("papers"),
    chapters: CHAPTERS,
    progress: progressOf,
    baseline: s.baseline,
    examDates: s.examDates,
    targetMinutesPerDay: Math.round(s.hoursPerDay * 60),
    targets: s.targets,
    openWeakFixes: all("weakFixes").filter((w) => !w.done).map((w) => w.chapterId),
    streak: computeStreak(studiedDays(), day, since).current,
    clatChapterIds: CLAT_CHAPTER_IDS,
    subjectName: (id) => subjectById(id).name,
    chapterName: (id) => {
      const c = chapterById(id);
      return c ? shortTitle(c) : id;
    },
  };
}

export function saveWeeklyReview(ws: Day, patch: { sundayNote?: string; done?: boolean }): void {
  const cur = get("reviews", ws);
  put("reviews", { id: ws, updatedAt: 0, weekStart: ws, answer: "", sundayNote: cur?.sundayNote ?? "", done: cur?.done ?? false, ...patch });
}

/** Her answer to the weekly question is a reflection, shared only if she ticks the box. */
export function saveReviewAnswer(ws: Day, text: string, shared: boolean): void {
  const id = `review:${ws}`;
  const cur = get("reflections", id);
  if (text.trim()) put("reflections", { id, updatedAt: 0, date: addDays(ws, 6), kind: "weekly_review", text: text.trim(), shared });
  else if (cur) put("reflections", { ...cur, deleted: true });
}

// ---------- CLAT Bridge ----------

/** Logs today's "read like a CLAT aspirant" item and ticks the optional Bridge task if there is one. */
export function logCaNote(n: { headline: string; learned: string; subject?: SubjectId; chapterId?: string }): void {
  const day = today();
  put("caNotes", { id: uid(), updatedAt: 0, date: day, headline: n.headline.trim(), learned: n.learned.trim(), subject: n.subject, chapterId: n.chapterId });
  const task = get("tasks", `clat:${day}`);
  if (task && task.status === "todo" && !task.chapterId) completeTask(task.id);
}

// ---------- answer-writing drills ----------

export interface DrillSave {
  questionId: string;
  subject: SubjectId;
  chapterId?: string;
  marks: number;
  secondsTaken: number;
  rubric: DrillRubric;
  photo?: Blob;
}

/** Records a drill, ticks today's drill task and lets a low score pull chapter confidence down. */
export function saveDrill(d: DrillSave): string {
  const id = uid();
  const score = rubricScore(d.rubric);
  put("drills", { id, updatedAt: 0, questionId: d.questionId, subject: d.subject, chapterId: d.chapterId, date: today(), marks: d.marks, secondsTaken: d.secondsTaken, rubric: d.rubric, score, hasPhoto: d.photo ? true : undefined });
  if (d.photo) void blobPut(`drill:${id}`, d.photo);
  if (d.chapterId && score < LOW_DRILL_SCORE) nudgeConfidence(d.chapterId, -1);
  const task = get("tasks", `drill:${today()}`);
  if (task && task.status === "todo") completeTask(task.id, Math.max(1, Math.round(d.secondsTaken / 60)));
  else writeDayLog(today(), all("tasks"));
  return id;
}
