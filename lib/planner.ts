// Study plan generation. Pure functions only: the same inputs always give the same plan.
//
// The plan is rebuilt from her actual state (what is read, revised, practised, attempted) every
// time, so missed days never pile up: unfinished work is simply placed again from today onward.
// Each piece of work has a deterministic id, so a rebuilt plan updates stored tasks in place.
//
// Hard rule: nothing that counts as preparation (first reads, practice, full timed papers) is ever
// placed after prepDeadline. What cannot fit is reported as a warning, never spilled into
// revision week.

import { WRITING_FORMATS, NUMERICAL_TOPICS, shortTitle, type ChapterSeed } from "@/data/chapters";
import { plannedMockIds } from "@/data/papers";
import { SUBJECTS, type SubjectId } from "@/data/subjects";
import { addDays, daysBetween, eachDay, maxDay, minDay, weekStart, weekday, type Day } from "./dates";
import { priorityScore, rankAll, type ChapterPriority } from "./priority";
import type { ChapterStatus, PlanTask, TaskKind, TaskStatus } from "./types";
import { STATUS_ORDER } from "./types";

export type Phase = "A" | "B" | "C" | "D" | "after";

export interface PlanConfig {
  planStart: Day;
  prepDeadline: Day;
  firstExam: Day;
  examDates: Record<SubjectId, Day>;
  hoursPerDay: number;
  mocksPerSubject: number;
  /** Days she accepted a lighter day (about 60% of planned hours). */
  lightDays: Day[];
  clat: boolean;
}

export interface ProgressLite {
  status: ChapterStatus;
  confidence: number;
  hidden?: boolean;
  lowPriority?: boolean;
  readOn?: Day;
}

export interface HistoryTask {
  id: string;
  date: Day;
  kind: TaskKind;
  status: TaskStatus;
  chapterId?: string;
  paperId?: string;
  subject?: SubjectId;
  optional?: boolean;
  minutes: number;
  minutesSpent?: number;
}

export interface PendingTest {
  id: string;
  title: string;
  subject: SubjectId;
  due: Day;
  minutes: number;
}

export interface PlanInput {
  today: Day;
  config: PlanConfig;
  chapters: ChapterSeed[];
  progress: Record<string, ProgressLite | undefined>;
  /** Tasks she has acted on (done, partly done or skipped). Untouched tasks are not history. */
  history: HistoryTask[];
  /** Paper ids she has already attempted (from the past-paper tracker). */
  attemptedPapers: string[];
  /** Paper ids already checked against the marking scheme. */
  checkedPapers?: string[];
  pendingTests: PendingTest[];
  /** Chapters that cost marks in a paper, drill or test and still need a fix. */
  weakFixes: { id: string; chapterId: string; since: Day }[];
  /** Practice attempts logged so far per writing format. */
  writingAttempts: Record<string, number>;
  /** True when board tasks are behind: the CLAT Bridge item is paused for today. */
  behind: boolean;
  /** Chapters that carry a ⚖ CLAT link. */
  clatChapterIds: string[];
  /** Chapters she agreed to focus on after a suggestion from her Guardian: their work comes first. */
  focusChapters?: string[];
}

export type PlanWarning =
  | { kind: "chapters_wont_fit"; subject: SubjectId; chapterIds: string[]; extraMinPerDay: number }
  | { kind: "mocks_wont_fit"; count: number; fits: number }
  | { kind: "trimmed"; count: number };

export interface PlanResult {
  tasks: PlanTask[];
  warnings: PlanWarning[];
  phaseDates: PhaseDates;
}

export interface PhaseDates {
  aEnd: Day;
  bEnd: Day;
  cEnd: Day; // = prepDeadline
  lastExam: Day;
}

export const PHASE_NAME: Record<Phase, string> = {
  A: "Cover",
  B: "Revise + Practise",
  C: "Mock mode",
  D: "Revision only",
  after: "Exams done",
};

const DRILL_MIN = 15;
const MOCK_MIN = 180;
const MAX_CORE_TASKS = 6;
/** 3–6 tasks a day; long study days get one or two more so the hours she chose are still filled. */
const maxCoreFor = (hours: number) => (hours <= 6 ? MAX_CORE_TASKS : hours <= 8 ? 7 : 8);
const MIN_CORE_TASKS = 3;
const SUBJECT_RUN_CAP = 120; // at most 2 hours of one subject in a row
const REVISION_GAPS = [3, 7, 21];

/** Phase boundaries. With the default dates: A ends 10 Jan, B ends 8 Feb, C ends 20 Feb. */
export function phaseDates(cfg: PlanConfig): PhaseDates {
  const span = Math.max(3, daysBetween(cfg.planStart, cfg.prepDeadline));
  const aEnd = addDays(cfg.planStart, Math.round(span * (30 / 71)));
  const bEnd = maxDay(aEnd, addDays(cfg.planStart, Math.round(span * (59 / 71))));
  const lastExam = Object.values(cfg.examDates).reduce((a, b) => maxDay(a, b), cfg.firstExam);
  return { aEnd, bEnd, cEnd: cfg.prepDeadline, lastExam };
}

export function phaseOf(day: Day, cfg: PlanConfig): Phase {
  const p = phaseDates(cfg);
  if (day <= p.aEnd) return "A";
  if (day <= p.bEnd) return "B";
  if (day <= p.cEnd) return "C";
  if (day <= p.lastExam) return "D";
  return "after";
}

/** Study minutes available on a day: lighter in revision-only days and on accepted lighter days. */
export function capacityMin(day: Day, cfg: PlanConfig): number {
  let cap = cfg.hoursPerDay * 60;
  if (phaseOf(day, cfg) === "D") cap *= 0.7;
  if (cfg.lightDays.includes(day)) cap *= 0.6;
  return Math.max(30, Math.round(cap / 5) * 5);
}

/** The CLAT Bridge guardrail: never in Phases C–D, never when behind, never when switched off. */
/** Added to a chapter's score when she has accepted it as a focus chapter. Larger than any normal score. */
export const FOCUS_BOOST = 1000;

export function clatAllowed(phase: Phase, behind: boolean, enabled: boolean): boolean {
  return enabled && !behind && (phase === "A" || phase === "B");
}

/** Spaced revision dates after a read: +3, +7, +21 days, pulled earlier if the deadline is closer. */
export function revisionDates(readOn: Day, prepDeadline: Day): Day[] {
  const out: Day[] = [];
  REVISION_GAPS.forEach((gap, i) => {
    const latest = addDays(prepDeadline, -(REVISION_GAPS.length - 1 - i));
    let due = minDay(addDays(readOn, gap), latest);
    const floor = addDays(i === 0 ? readOn : out[i - 1], 1);
    if (due < floor) due = floor;
    out.push(due);
  });
  return out;
}

interface Item {
  base: string;
  kind: TaskKind;
  subject: SubjectId;
  chapterId?: string;
  paperId?: string;
  testId?: string;
  pass?: number;
  label?: string;
  action: string;
  minutes: number;
  earliest: Day;
  due?: Day;
  /** Lower class is placed first. */
  cls: number;
  score: number;
  /** Must fit before the deadline, or she gets a warning. */
  must: boolean;
  /** Full papers are exempt from the two-hours-per-subject rule. */
  exempt?: boolean;
}

const NEVER = "9999-12-31";
const statusAtLeast = (s: ChapterStatus, min: ChapterStatus) => STATUS_ORDER.indexOf(s) >= STATUS_ORDER.indexOf(min);

function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

/** Base id of a stored task id: strips the "~2" retry suffix added after a skip or partial. */
export function baseId(id: string): string {
  return id.replace(/~\d+$/, "");
}

function mkTask(item: Item, date: Day, id: string, order: number): PlanTask {
  return {
    id,
    updatedAt: 0,
    date,
    kind: item.kind,
    subject: item.subject,
    chapterId: item.chapterId,
    paperId: item.paperId,
    testId: item.testId,
    pass: item.pass,
    label: item.label,
    action: item.action,
    minutes: item.minutes,
    status: "todo",
    order,
  };
}

/** Orders a day's tasks so no subject runs for more than two hours in a row. */
export function interleave<T extends { subject: SubjectId; minutes: number; kind: TaskKind }>(tasks: T[]): T[] {
  const rest = [...tasks];
  const out: T[] = [];
  let run = 0;
  let last: SubjectId | null = null;
  while (rest.length) {
    let idx = rest.findIndex((t) => t.subject !== last || run + t.minutes <= SUBJECT_RUN_CAP);
    // Prefer switching subject when there is a choice, so the day feels varied.
    const other = rest.findIndex((t) => t.subject !== last);
    if (last !== null && other !== -1 && rest[other].kind !== "mock") idx = other;
    if (idx === -1) idx = 0;
    const [t] = rest.splice(idx, 1);
    run = t.subject === last ? run + t.minutes : t.minutes;
    last = t.subject;
    out.push(t);
  }
  return out;
}

export function generatePlan(input: PlanInput): PlanResult {
  const { today, config: cfg } = input;
  const pd = phaseDates(cfg);
  const ranks = rankAll(
    input.chapters,
    new Set(input.chapters.filter((c) => input.progress[c.id]?.hidden).map((c) => c.id)),
  );
  const rank = (id: string): ChapterPriority => ranks.get(id) ?? { level: "Low", weight: 0, starred: false };
  const conf = (id: string) => input.progress[id]?.confidence ?? 3;
  const focusSet = new Set(input.focusChapters ?? []);
  // An accepted focus chapter outranks everything else in its class, without changing her own ratings.
  const score = (id: string) => priorityScore(rank(id).weight, conf(id)) + (focusSet.has(id) ? FOCUS_BOOST : 0);

  const active = input.chapters.filter((c) => c.inSyllabus && !input.progress[c.id]?.hidden);
  const study = active.filter((c) => c.kind !== "skill");

  // What history tells us.
  const doneBases = new Set<string>();
  const attempts = new Map<string, number>();
  const partialSpent = new Map<string, number>();
  const doneDates = new Map<string, Day>();
  for (const h of input.history) {
    const b = baseId(h.id);
    if (h.status === "done") {
      doneBases.add(b);
      doneDates.set(b, h.date);
    } else if (h.status === "partial" || h.status === "skipped") {
      attempts.set(b, (attempts.get(b) ?? 0) + 1);
      if (h.status === "partial") partialSpent.set(b, (partialSpent.get(b) ?? 0) + (h.minutesSpent ?? Math.round(h.minutes / 2)));
    }
  }
  const actedIds = new Set(input.history.map((h) => h.id));
  // Work she already touched today is not offered again today; it comes back tomorrow.
  const touchedToday = new Set(input.history.filter((h) => h.date === today).map((h) => baseId(h.id)));
  const actedToday = input.history.filter((h) => h.date === today && h.kind !== "drill" && h.kind !== "exam" && !h.optional);
  const taskId = (base: string) => {
    const n = attempts.get(base) ?? 0;
    return n ? `${base}~${n + 1}` : base;
  };
  const remaining = (base: string, minutes: number) => Math.max(15, minutes - (partialSpent.get(base) ?? 0));

  const items: Item[] = [];
  const readDay = new Map<string, Day>(); // when each chapter is (or will be) read

  const revMinutes = (id: string) => ({ High: 25, Medium: 20, Low: 15 })[rank(id).level];

  const addRevisions = (c: ChapterSeed, readOn: Day, alreadyDone: number) => {
    const dates = revisionDates(readOn, cfg.prepDeadline);
    dates.forEach((due, i) => {
      const pass = i + 1;
      const base = `rev${pass}:${c.id}`;
      if (pass <= alreadyDone || doneBases.has(base)) return;
      if (due > cfg.prepDeadline) return;
      const lvl = rank(c.id).level;
      items.push({
        base,
        kind: "revise",
        subject: c.subject,
        chapterId: c.id,
        pass,
        action: pass === 1 ? "Quick revision: recall the main points, then check" : pass === 2 ? "Second revision: key terms, dates and one diagram or map" : "Third revision: say it aloud from memory",
        minutes: remaining(base, revMinutes(c.id)),
        earliest: maxDay(due, today),
        due,
        cls: pass === 1 ? 2 : 4,
        score: score(c.id),
        must: pass === 1 && !input.progress[c.id]?.lowPriority,
        // Third revisions of low-priority chapters are the first thing trimmed when time is short.
        ...(pass === 3 && lvl === "Low" ? { cls: 7 } : {}),
      });
    });
  };

  for (const c of study) {
    const p = input.progress[c.id];
    const status = p?.status ?? "not_started";
    const low = !!p?.lowPriority;
    const readBase = `read:${c.id}`;
    const isRead = statusAtLeast(status, "read") || doneBases.has(readBase);
    const revsDone = Math.max(
      statusAtLeast(status, "revised") ? 1 : 0,
      [1, 2, 3].filter((k) => doneBases.has(`rev${k}:${c.id}`)).length,
    );

    if (!isRead) {
      items.push({
        base: readBase,
        kind: "first_read",
        subject: c.subject,
        chapterId: c.id,
        action: c.kind === "poem" ? "First read + note the theme and poetic devices" : "First read + mark key terms",
        minutes: remaining(readBase, c.readMinutes),
        earliest: today,
        cls: 3,
        score: score(c.id) * (low ? 0.2 : 1),
        must: !low,
      });
    } else {
      const on = p?.readOn ?? doneDates.get(readBase) ?? today;
      readDay.set(c.id, on);
      if (status !== "confident") addRevisions(c, on, revsDone);
    }

    const pracBase = `prac:${c.id}`;
    if (!statusAtLeast(status, "practised") && !doneBases.has(pracBase)) {
      items.push({
        base: pracBase,
        kind: "practise",
        subject: c.subject,
        chapterId: c.id,
        action: "Practise past-paper questions from this chapter",
        minutes: remaining(pracBase, rank(c.id).level === "Low" ? 20 : 30),
        earliest: isRead ? today : NEVER,
        cls: 5,
        score: score(c.id),
        must: rank(c.id).level === "High" && !low,
      });
    }

    const finalBase = `final:${c.id}`;
    if (status !== "confident" && !doneBases.has(finalBase)) {
      items.push({
        base: finalBase,
        kind: "final_pass",
        subject: c.subject,
        chapterId: c.id,
        action: "Final pass: skim notes, fix anything shaky",
        minutes: remaining(finalBase, 20),
        earliest: isRead ? maxDay(today, addDays(pd.bEnd, 1)) : NEVER,
        cls: 6,
        score: score(c.id),
        must: false,
      });
    }
  }

  // Weak-chapter fixes from papers, drills and tests.
  for (const w of input.weakFixes) {
    const c = active.find((x) => x.id === w.chapterId);
    const base = `fix:${w.id}`;
    if (!c || doneBases.has(base)) continue;
    items.push({
      base,
      kind: "weak_fix",
      subject: c.subject,
      chapterId: c.id,
      action: "Weak-chapter fix: redo the questions that cost marks",
      minutes: remaining(base, 25),
      earliest: maxDay(today, w.since),
      due: addDays(w.since, 3),
      cls: 2,
      score: score(c.id) + 5,
      must: false,
    });
  }

  // Full timed papers: the sample paper first, spread over Phases B and C, at most one a day.
  const mockStart = maxDay(today, addDays(pd.aEnd, 1));
  const mockEnd = cfg.prepDeadline;
  const attempted = new Set(input.attemptedPapers);
  const mockQueue: { subject: SubjectId; paperId: string }[] = [];
  const perSubject = SUBJECTS.map((s) => {
    const planned = plannedMockIds(s.id).slice(0, Math.max(0, cfg.mocksPerSubject));
    const extra = [...attempted].filter((id) => id.includes(`-${s.id}`) && !planned.includes(id)).length;
    const left = planned.filter((id) => !attempted.has(id) && !doneBases.has(`mock:${id}`));
    return { subject: s.id, left: left.slice(0, Math.max(0, left.length - extra)) };
  });
  for (let round = 0; round < 12; round++) {
    for (const s of perSubject) if (s.left[round]) mockQueue.push({ subject: s.subject, paperId: s.left[round] });
  }
  const mockDays = mockStart <= mockEnd ? daysBetween(mockStart, mockEnd) + 1 : 0;
  mockQueue.forEach((m, i) => {
    const base = `mock:${m.paperId}`;
    const offset = mockDays > 0 ? Math.floor(((i + 0.5) * mockDays) / mockQueue.length) : 0;
    items.push({
      base,
      kind: "mock",
      subject: m.subject,
      paperId: m.paperId,
      action: m.paperId.startsWith("sqp-") ? "Sample paper under timed conditions: shows this year's pattern" : "Solve under timed conditions",
      minutes: MOCK_MIN,
      earliest: mockDays > 0 ? addDays(mockStart, Math.min(offset, mockDays - 1)) : NEVER,
      cls: 1,
      score: 100 - i,
      must: true,
      exempt: true,
    });
  });
  // Papers attempted but not yet checked against the marking scheme come back as a short task.
  for (const h of input.history) {
    if (h.kind === "mock" && h.status === "done" && h.paperId && !doneBases.has(`check:${h.paperId}`) && !(input.checkedPapers ?? []).includes(h.paperId)) {
      const subject = SUBJECTS.find((s) => h.paperId!.includes(`-${s.id}`))?.id;
      if (subject) {
        items.push({
          base: `check:${h.paperId}`,
          kind: "check_paper",
          subject,
          paperId: h.paperId,
          action: "Check your paper against the marking scheme and log the score",
          minutes: 30,
          earliest: maxDay(today, addDays(h.date, 1)),
          cls: 2,
          score: 50,
          must: false,
        });
      }
    }
  }

  // English writing formats: three practice attempts each, spread up to the deadline.
  const writingLeft: string[] = [];
  for (let n = 1; n <= 3; n++) {
    for (const f of WRITING_FORMATS) {
      const base = `write:${slug(f)}:${n}`;
      if ((input.writingAttempts[f] ?? 0) >= n || doneBases.has(base)) continue;
      writingLeft.push(base + "|" + f + "|" + n);
    }
  }
  const prepDaysLeft = Math.max(1, daysBetween(today, cfg.prepDeadline) - 2);
  writingLeft.forEach((entry, i) => {
    const [base, f, n] = entry.split("|");
    items.push({
      base,
      kind: "writing",
      subject: "english",
      chapterId: "eng-writing",
      label: f,
      action: `Writing practice ${n} of 3: write one, then check the format`,
      minutes: 25,
      earliest: addDays(today, Math.floor((i * prepDaysLeft) / writingLeft.length)),
      cls: 4,
      score: 10,
      must: false,
    });
  });

  // Weekly skill practice: maps, unseen passages and numericals. These belong to their week.
  const skillItems = (day: Day): Item[] => {
    const ws = weekStart(day);
    const wd = weekday(day);
    const weekNo = Math.floor(daysBetween(weekStart(cfg.planStart), ws) / 7);
    const out: Item[] = [];
    const add = (base: string, onWeekday: number, it: Omit<Item, "base" | "earliest" | "cls" | "score" | "must">) => {
      if (doneBases.has(base)) return;
      const isoWd = wd === 0 ? 7 : wd;
      if (isoWd < onWeekday) return;
      out.push({ ...it, base, earliest: day, cls: 4, score: 8, must: false });
    };
    add(`map:history:${ws}`, 3, { kind: "map", subject: "history", action: "Map practice: locate and label this week's items", minutes: 20, label: "Map practice" });
    add(`map:geography:${ws}`, 6, { kind: "map", subject: "geography", chapterId: "geo-map", action: "Map practice: India and World items", minutes: 20 });
    add(`readp:${ws}:1`, 2, { kind: "reading", subject: "english", chapterId: "eng-reading", action: "One unseen passage, timed (about 20 minutes)", minutes: 20 });
    add(`readp:${ws}:2`, 5, { kind: "reading", subject: "english", chapterId: "eng-reading", action: "One case-based passage with data, timed", minutes: 20 });
    const t1 = NUMERICAL_TOPICS[(weekNo * 2) % NUMERICAL_TOPICS.length];
    const t2 = NUMERICAL_TOPICS[(weekNo * 2 + 1) % NUMERICAL_TOPICS.length];
    add(`num:${ws}:1`, 4, { kind: "numericals", subject: "economics", label: t1, action: "Numericals practice: 4–5 questions", minutes: 25 });
    add(`num:${ws}:2`, 7, { kind: "numericals", subject: "economics", label: t2, action: "Numericals practice: 4–5 questions", minutes: 25 });
    return out;
  };

  const tasks: PlanTask[] = [];
  const placed = new Set<string>();
  const lastTouched = new Map<SubjectId, Day>();
  const drillSubjects = SUBJECTS.map((s) => s.id);
  const clatSet = new Set(input.clatChapterIds);
  const dayIndex = (d: Day) => daysBetween(cfg.planStart, d);

  const testsByDay = new Map<Day, PendingTest[]>();
  for (const t of input.pendingTests) {
    const day = maxDay(today, t.due > today ? addDays(t.due, -1) : t.due);
    testsByDay.set(day, [...(testsByDay.get(day) ?? []), t]);
  }
  const placeTests = (d: Day, list: PlanTask[]) => {
    for (const t of testsByDay.get(d) ?? []) {
      list.push({
        id: `test:${t.id}`,
        updatedAt: 0,
        date: d,
        kind: "test",
        subject: t.subject,
        testId: t.id,
        label: t.title,
        action: "Test from your brother",
        minutes: t.minutes,
        status: "todo",
        order: 0,
      });
    }
  };

  // ---------- Phases A–C: preparation, day by day ----------
  const prepEnd = cfg.prepDeadline;
  if (today <= prepEnd) {
    for (const d of eachDay(today, prepEnd)) {
      const phase = phaseOf(d, cfg);
      const cap = capacityMin(d, cfg);
      let used = DRILL_MIN;
      const dayTasks: PlanTask[] = [];
      const subjMin = new Map<SubjectId, number>();
      let core = 0;
      let mockToday = false;
      const maxCore = maxCoreFor(cfg.hoursPerDay);

      // What she has already done (or set aside) today uses up today's time.
      if (d === today) {
        for (const h of actedToday) {
          used += h.status === "skipped" ? 0 : h.minutes;
          core++;
          if (h.kind === "mock") mockToday = true;
          else if (h.subject) subjMin.set(h.subject, (subjMin.get(h.subject) ?? 0) + h.minutes);
          if (h.subject) lastTouched.set(h.subject, d);
        }
      }

      placeTests(d, dayTasks);
      for (const t of dayTasks) {
        used += t.minutes;
        core++;
      }

      const skills = skillItems(d);
      const pool = () => {
        const readsLeft = phase === "A" && items.some((it) => it.kind === "first_read" && !placed.has(it.base));
        return [...items, ...skills].filter((it) => {
          if (placed.has(it.base) || it.earliest > d) return false;
          if (d === today && touchedToday.has(it.base)) return false;
          if (it.kind === "practise" && readsLeft) return false;
          if (it.kind === "mock" && mockToday) return false;
          return true;
        });
      };

      const stale = (s: SubjectId) => {
        const lt = lastTouched.get(s);
        return lt === undefined ? dayIndex(d) >= 2 : daysBetween(lt, d) >= 3;
      };

      // No subject goes quiet: if one has had nothing for three days and has no work due today,
      // it gets a short revision of something already read.
      const available = pool();
      for (const sub of SUBJECTS) {
        if (!stale(sub.id) || available.some((it) => it.subject === sub.id && it.kind !== "mock")) continue;
        const list = study.filter((c) => c.subject === sub.id && (readDay.get(c.id) ?? NEVER) < d).sort((a, b) => score(b.id) - score(a.id));
        if (!list.length || used + 20 > cap + 10) continue;
        const c = list[dayIndex(d) % list.length];
        dayTasks.push({
          id: `qrev:${c.id}:${d}`,
          updatedAt: 0,
          date: d,
          kind: "quick_revision",
          subject: c.subject,
          chapterId: c.id,
          action: "Quick revision from your notes",
          minutes: 20,
          status: "todo",
          order: 0,
        });
        used += 20;
        core++;
        subjMin.set(sub.id, 20);
        lastTouched.set(sub.id, d);
      }

      while (core < maxCore) {
        const candidates = pool().filter((it) => {
          if (it.kind === "mock") return core === 0 || cap - used >= it.minutes;
          if (used + it.minutes > cap + 10) return false;
          return (subjMin.get(it.subject) ?? 0) + it.minutes <= SUBJECT_RUN_CAP;
        });
        if (!candidates.length) break;
        // A subject that has gone quiet gets one pick ahead of everything except tests and papers.
        const staleNow = new Map(SUBJECTS.map((x) => [x.id, stale(x.id)]));
        const quiet = (it: Item) => (it.cls > 1 && staleNow.get(it.subject) && !(subjMin.get(it.subject) ?? 0) ? 0 : 1);
        const cmp = (a: Item, b: Item) => {
          if (a.cls <= 1 || b.cls <= 1) {
            if (a.cls !== b.cls) return a.cls - b.cls;
          } else if (quiet(a) !== quiet(b)) return quiet(a) - quiet(b);
          if (a.cls !== b.cls) return a.cls - b.cls;
          if (a.kind === "revise" && b.kind === "revise" && a.due !== b.due) return (a.due ?? "") < (b.due ?? "") ? -1 : 1;
          const ta = (subjMin.get(a.subject) ?? 0) > 0 ? 1 : 0;
          const tb = (subjMin.get(b.subject) ?? 0) > 0 ? 1 : 0;
          if (ta !== tb) return ta - tb;
          const sa = staleNow.get(a.subject) ? 0 : 1;
          const sb = staleNow.get(b.subject) ? 0 : 1;
          if (sa !== sb) return sa - sb;
          if (a.score !== b.score) return b.score - a.score;
          return a.base < b.base ? -1 : 1;
        };
        let it = candidates[0];
        for (const c of candidates) if (cmp(c, it) < 0) it = c;
        placed.add(it.base);
        dayTasks.push(mkTask(it, d, taskId(it.base), 0));
        used += it.minutes;
        core++;
        if (it.kind === "mock") mockToday = true;
        else subjMin.set(it.subject, (subjMin.get(it.subject) ?? 0) + it.minutes);
        lastTouched.set(it.subject, d);

        // A placed first read unlocks its revisions and practice.
        if (it.kind === "first_read" && it.chapterId) {
          const c = study.find((x) => x.id === it.chapterId)!;
          readDay.set(c.id, d);
          addRevisions(c, d, 0);
          for (const other of items) {
            if (other.chapterId !== c.id) continue;
            if (other.kind === "practise") other.earliest = addDays(d, 1);
            if (other.kind === "final_pass") other.earliest = maxDay(addDays(d, 1), addDays(pd.bEnd, 1));
          }
        }
      }

      // Never leave a thin day: top up with quick revision of what is already read.
      if (core < MIN_CORE_TASKS) {
        const readAlready = study
          .filter((c) => (readDay.get(c.id) ?? NEVER) < d && !dayTasks.some((t) => t.chapterId === c.id))
          .sort((a, b) => score(b.id) - score(a.id));
        const start = dayIndex(d) % Math.max(1, readAlready.length);
        for (let i = 0; i < readAlready.length && core < MIN_CORE_TASKS && used + 20 <= cap + 10; i++) {
          const c = readAlready[(start + i) % readAlready.length];
          dayTasks.push({
            id: `qrev:${c.id}:${d}`,
            updatedAt: 0,
            date: d,
            kind: "quick_revision",
            subject: c.subject,
            chapterId: c.id,
            action: "Quick revision from your notes",
            minutes: 20,
            status: "todo",
            order: 0,
          });
          used += 20;
          core++;
        }
      }

      // One answer-writing drill a day, rotating across subjects.
      const drillSubject = drillSubjects[((dayIndex(d) % 5) + 5) % 5];
      const ordered = interleave(dayTasks);
      ordered.splice(Math.min(1, ordered.length), 0, {
        id: `drill:${d}`,
        updatedAt: 0,
        date: d,
        kind: "drill",
        subject: drillSubject,
        action: "One past-paper question, written out by hand, then a quick self-check",
        minutes: DRILL_MIN,
        status: "todo",
        order: 0,
      });

      // CLAT Bridge: at most one optional 10–15 minute item, and only when the guardrail allows.
      if (clatAllowed(phase, d === today && input.behind, cfg.clat)) {
        const linked = ordered.find((t) => t.chapterId && clatSet.has(t.chapterId) && dayIndex(d) % 2 === 1);
        ordered.push({
          id: `clat:${d}`,
          updatedAt: 0,
          date: d,
          kind: "clat",
          subject: linked?.subject ?? "english",
          chapterId: linked?.chapterId,
          action: linked ? "CLAT Bridge: one tiny extra on this chapter" : "Read like a CLAT aspirant: one editorial or news article",
          minutes: linked ? 10 : 15,
          status: "todo",
          optional: true,
          order: 0,
        });
      }

      ordered.forEach((t, i) => {
        t.order = i;
        if (!actedIds.has(t.id)) tasks.push(t);
      });
    }
  }

  // ---------- Phase D: revision only, from the day after the deadline to the last exam ----------
  const exams = SUBJECTS.map((s) => ({ subject: s.id, date: cfg.examDates[s.id] })).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const dStart = maxDay(today, addDays(cfg.prepDeadline, 1));
  const rot = new Map<SubjectId, number>();
  const revisionList = (s: SubjectId) =>
    active
      .filter((c) => c.subject === s && c.kind !== "skill")
      .filter((c) => rank(c.id).level === "High" || conf(c.id) <= 2 || rank(c.id).starred)
      .sort((a, b) => score(b.id) - score(a.id));
  const anyList = (s: SubjectId) => active.filter((c) => c.subject === s && c.kind !== "skill").sort((a, b) => score(b.id) - score(a.id));

  const quick = (s: SubjectId, d: Day, minutes: number): PlanTask | null => {
    const list = revisionList(s).length ? revisionList(s) : anyList(s);
    if (!list.length) return null;
    const i = rot.get(s) ?? 0;
    rot.set(s, i + 1);
    const c = list[i % list.length];
    return {
      id: `qrev:${c.id}:${d}`,
      updatedAt: 0,
      date: d,
      kind: "quick_revision",
      subject: s,
      chapterId: c.id,
      action: rank(c.id).starred ? "Quick revision: ★ repeated topics first" : "Quick revision from your notes",
      minutes,
      status: "todo",
      order: 0,
    };
  };
  const extras = (s: SubjectId, d: Day): PlanTask[] => {
    const mk = (kind: TaskKind, suffix: string, action: string, minutes: number, label?: string): PlanTask => ({
      id: `${suffix}:${s}:${d}`,
      updatedAt: 0,
      date: d,
      kind,
      subject: s,
      label,
      action,
      minutes,
      status: "todo",
      order: 0,
    });
    const out: PlanTask[] = [mk("notes", "notes", "Read through your own notes", 20, "Your notes")];
    if (s === "english") {
      out.push(mk("writing", "formats", "Writing formats: one look at each layout", 20, "Writing formats"));
      out.push(mk("reading", "readp", "One short unseen passage, untimed", 15, "Unseen passage"));
    }
    if (s === "history" || s === "geography") out.push(mk("map", "mapd", "Map practice: your marked maps", 20, "Map practice"));
    if (s === "economics") out.push(mk("numericals", "numd", "Numericals: a few mixed questions", 20, "Numericals"));
    return out;
  };

  if (dStart <= pd.lastExam) {
    for (const d of eachDay(dStart, pd.lastExam)) {
      const cap = capacityMin(d, cfg);
      const dayTasks: PlanTask[] = [];
      const todays = exams.filter((e) => e.date === d);
      const upcoming = exams.filter((e) => e.date > d);
      const focusDate = todays.length ? upcoming[0]?.date : exams.find((e) => e.date >= d)?.date;
      const focus = exams.filter((e) => e.date === focusDate).map((e) => e.subject);

      for (const e of todays) {
        dayTasks.push({
          id: `exam:${e.subject}`,
          updatedAt: 0,
          date: d,
          kind: "exam",
          subject: e.subject,
          action: "Exam day. You've prepared for this. Breathe, read the paper fully, start with what you know.",
          minutes: 0,
          status: "todo",
          order: 0,
        });
      }
      placeTests(d, dayTasks);

      const isEve = focusDate !== undefined && focusDate === addDays(d, 1);
      if (focus.length && isEve) {
        // The day before an exam: short revision and the exam-eve checklist. No full paper.
        for (const s of focus) {
          const r1 = quick(s, d, 30);
          const r2 = quick(s, d, 30);
          if (r1) dayTasks.push({ ...r1, id: `everev1:${s}:${d}`, action: "★ repeated topics: one calm look" });
          if (r2 && focus.length === 1) dayTasks.push({ ...r2, id: `everev2:${s}:${d}`, action: "High-priority chapter: skim your notes" });
          dayTasks.push({
            id: `eve:${s}`,
            updatedAt: 0,
            date: d,
            kind: "exam_eve",
            subject: s,
            action: "Exam-eve checklist: pack your kit, sleep by 10:30 pm",
            minutes: 10,
            status: "todo",
            order: 0,
          });
        }
      } else if (focus.length) {
        const budget = todays.length ? Math.round(cap * 0.4) : cap - DRILL_MIN;
        const beforeFirst = d < exams[0].date;
        const focusShare = beforeFirst ? 0.65 : 0.85;
        let used = 0;
        let fi = 0;
        const focusBudget = Math.round(budget * focusShare);
        const extraQueue = focus.flatMap((s) => extras(s, d));
        const pattern = dayIndex(d) % 2;
        while (used + 25 <= focusBudget + 10 && dayTasks.filter((t) => t.kind !== "exam").length < MAX_CORE_TASKS - 1) {
          const s = focus[fi % focus.length];
          const useExtra = extraQueue.length && fi % 3 === 1 + pattern;
          const t = useExtra ? extraQueue.shift()! : quick(s, d, 25);
          fi++;
          if (!t || dayTasks.some((x) => x.id === t.id)) break;
          dayTasks.push(t);
          used += t.minutes;
          if (fi > 12) break;
        }
        // A light touch on the other subjects still to come.
        const others = [...new Set(upcoming.map((e) => e.subject))].filter((s) => !focus.includes(s));
        let oi = dayIndex(d);
        while (others.length && used + 20 <= budget + 10 && dayTasks.filter((t) => t.kind !== "exam").length < MAX_CORE_TASKS) {
          const t = quick(others[oi % others.length], d, 20);
          oi++;
          if (!t || dayTasks.some((x) => x.id === t.id)) break;
          dayTasks.push(t);
          used += t.minutes;
          if (oi - dayIndex(d) >= others.length) break;
        }
        if (!todays.length) {
          dayTasks.push({
            id: `drill:${d}`,
            updatedAt: 0,
            date: d,
            kind: "drill",
            subject: focus[dayIndex(d) % focus.length],
            action: "One past-paper question by hand: keep your hand in",
            minutes: DRILL_MIN,
            status: "todo",
            order: 0,
          });
        }
      }

      const examFirst = dayTasks.filter((t) => t.kind === "exam");
      const restTasks = interleave(dayTasks.filter((t) => t.kind !== "exam" && t.kind !== "exam_eve"));
      const eve = dayTasks.filter((t) => t.kind === "exam_eve");
      [...examFirst, ...restTasks, ...eve].forEach((t, i) => {
        t.order = i;
        if (!actedIds.has(t.id)) tasks.push(t);
      });
    }
  }

  // ---------- Warnings: what cannot fit before the deadline ----------
  const warnings: PlanWarning[] = [];
  const unplaced = items.filter((it) => !placed.has(it.base));
  const daysLeft = Math.max(1, daysBetween(today, cfg.prepDeadline) + 1);
  const bySubject = new Map<SubjectId, Item[]>();
  for (const it of unplaced) {
    if (it.kind === "first_read" && it.must) bySubject.set(it.subject, [...(bySubject.get(it.subject) ?? []), it]);
  }
  const mustMinutes = unplaced.filter((it) => it.must).reduce((n, it) => n + it.minutes, 0);
  const extra = Math.max(15, Math.ceil(mustMinutes / daysLeft / 15) * 15);
  for (const [subject, list] of bySubject) {
    warnings.push({ kind: "chapters_wont_fit", subject, chapterIds: list.map((it) => it.chapterId!), extraMinPerDay: extra });
  }
  const mocksLeft = unplaced.filter((it) => it.kind === "mock").length;
  if (mocksLeft) warnings.push({ kind: "mocks_wont_fit", count: mocksLeft, fits: mockQueue.length - mocksLeft });
  const trimmed = unplaced.filter((it) => !it.must && it.kind !== "first_read" && it.earliest !== NEVER).length;
  if (trimmed) warnings.push({ kind: "trimmed", count: trimmed });

  return { tasks, warnings, phaseDates: pd };
}

/** A kind, specific sentence for a warning. */
export function warningText(w: PlanWarning, subjectName: (s: SubjectId) => string, deadlineLabel: string): string {
  if (w.kind === "chapters_wont_fit") {
    const n = w.chapterIds.length;
    return `At this pace, ${n} ${subjectName(w.subject)} chapter${n === 1 ? "" : "s"} won't be covered by ${deadlineLabel} — add ${w.extraMinPerDay} min/day or mark ${n === 1 ? "it" : "them"} low priority?`;
  }
  if (w.kind === "mocks_wont_fit") {
    return `${w.count} full timed paper${w.count === 1 ? "" : "s"} won't fit before ${deadlineLabel}. You could add study time, or plan fewer papers per subject in Settings.`;
  }
  return `To fit your hours, ${w.count} lighter item${w.count === 1 ? "" : "s"} (extra revisions and final passes) are left out for now. The important work is all still planned.`;
}

export interface ReflowResult {
  tasks: PlanTask[];
  /** Missed tasks that were moved forward. */
  moved: number;
  movedToToday: number;
}

/**
 * Merges a freshly generated plan with what is stored.
 * - Anything she acted on stays exactly as it was.
 * - Untouched tasks from earlier days that are still needed move forward (movedFrom is recorded).
 * - Untouched tasks no longer in the plan are dropped.
 */
export function reflow(stored: PlanTask[], fresh: PlanTask[], today: Day, now: number): ReflowResult {
  const out: PlanTask[] = [];
  const keep = new Map<string, PlanTask>();
  for (const t of stored) {
    if (t.deleted) continue;
    if (t.status !== "todo") {
      out.push(t);
      keep.set(t.id, t);
    }
  }
  const prev = new Map(stored.filter((t) => !t.deleted && t.status === "todo").map((t) => [t.id, t]));
  let moved = 0;
  let movedToToday = 0;
  for (const t of fresh) {
    if (keep.has(t.id)) continue;
    const before = prev.get(t.id);
    const next: PlanTask = { ...t, updatedAt: now };
    if (before) {
      if (before.date < today && t.date >= today) {
        next.movedFrom = before.movedFrom ?? before.date;
        moved++;
        if (t.date === today) movedToToday++;
      } else if (before.movedFrom) {
        next.movedFrom = before.movedFrom;
      }
      const same =
        before.date === next.date && before.order === next.order && before.minutes === next.minutes && before.action === next.action && before.movedFrom === next.movedFrom;
      if (same) next.updatedAt = before.updatedAt;
    }
    out.push(next);
  }
  return { tasks: out, moved, movedToToday };
}

export function adjustedText(r: { moved: number; movedToToday: number }): string | null {
  if (!r.moved) return null;
  const n = r.moved;
  return `Plan adjusted: ${n} task${n === 1 ? "" : "s"} moved forward${r.movedToToday ? ` (${r.movedToToday} to today)` : ""}. Nothing is lost.`;
}

export function taskTitle(t: Pick<PlanTask, "chapterId" | "label" | "paperId" | "kind">, chapters: ChapterSeed[], paperLabel?: (id: string) => string | undefined): string {
  if (t.chapterId) {
    const c = chapters.find((x) => x.id === t.chapterId);
    if (c) return t.label && t.kind === "writing" ? `Writing · ${t.label}` : shortTitle(c);
  }
  if (t.paperId) return paperLabel?.(t.paperId) ?? t.paperId;
  return t.label ?? "";
}
