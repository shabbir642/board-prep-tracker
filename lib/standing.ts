// "Where do I stand?" for the Progress screen: per-subject standing, what to fix next, and
// whether first reads are on pace. Pure, so the rules can be tested.

import type { ChapterSeed } from "@/data/chapters";
import type { SubjectId } from "@/data/subjects";
import { activeChapters, coverage, type ProgressView } from "./coverage";
import { addDays, daysBetween, type Day } from "./dates";
import { priorityScore, rankAll, type Level } from "./priority";
import type { ChapterStatus } from "./types";

export type Prog = ProgressView & { readOn?: Day; lowPriority?: boolean };
export type ScoredPaper = { subject: SubjectId; date: Day; marks?: number; maxMarks: number; deleted?: boolean };

export interface Score {
  marks: number;
  maxMarks: number;
  percent: number;
  date: Day;
}

export interface SubjectStanding {
  subject: SubjectId;
  chapters: number;
  /** Read at least once. */
  read: number;
  /** Revised, practised or confident. */
  revised: number;
  coverage: number;
  papersDone: number;
  latest?: Score;
  best?: Score;
  /** Latest score minus her target, in percentage points. */
  gap?: number;
}

const REVISED: ChapterStatus[] = ["revised", "practised", "confident"];

/**
 * Chapters and poems she reads. Skills (map work, writing formats, unseen passages) are practised
 * through their own checklists and the plan never schedules a "first read" for them.
 */
function study(chapters: ChapterSeed[], progress: (id: string) => Prog, subject?: SubjectId): ChapterSeed[] {
  return activeChapters(chapters, progress, subject).filter((c) => c.kind !== "skill");
}

export function subjectStanding(chapters: ChapterSeed[], progress: (id: string) => Prog, papers: ScoredPaper[], subject: SubjectId, target: number): SubjectStanding {
  const mine = study(chapters, progress, subject);
  const scores: Score[] = papers
    .filter((p) => !p.deleted && p.subject === subject && p.marks !== undefined && p.maxMarks > 0)
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .map((p) => ({ marks: p.marks!, maxMarks: p.maxMarks, percent: Math.round((p.marks! / p.maxMarks) * 100), date: p.date }));
  const latest = scores.at(-1);
  const best = scores.reduce<Score | undefined>((b, x) => (!b || x.percent > b.percent ? x : b), undefined);
  return {
    subject,
    chapters: mine.length,
    read: mine.filter((c) => progress(c.id).status !== "not_started").length,
    revised: mine.filter((c) => REVISED.includes(progress(c.id).status)).length,
    coverage: coverage(chapters, progress, subject),
    papersDone: scores.length,
    latest,
    best,
    gap: latest ? latest.percent - target : undefined,
  };
}

export type FixReason = "weak_paper" | "not_started" | "low_confidence" | "needs_revision";

export interface FixItem {
  chapter: ChapterSeed;
  level: Level;
  reason: FixReason;
  confidence: number;
}

const WEAK_BOOST = 1000;

/**
 * The chapters most worth her next free hour: ones that cost marks in a paper first, then the
 * same order the plan uses (past-paper weight × how unsure she is). At most two per subject, so
 * the list never becomes one subject's to-do list.
 */
export function fixNext(chapters: ChapterSeed[], progress: (id: string) => Prog, weak: ReadonlySet<string>, n = 5): FixItem[] {
  const hidden = new Set(chapters.filter((c) => progress(c.id).hidden).map((c) => c.id));
  const ranks = rankAll(chapters, hidden);
  const scored = study(chapters, progress)
    .map((c) => ({ c, p: progress(c.id), rank: ranks.get(c.id) }))
    .filter(({ c, p }) => weak.has(c.id) || (p.status !== "confident" && !p.lowPriority))
    .map(({ c, p, rank }) => {
      const reason: FixReason = weak.has(c.id) ? "weak_paper" : p.status === "not_started" ? "not_started" : p.confidence <= 2 ? "low_confidence" : "needs_revision";
      return { chapter: c, level: rank?.level ?? "Low", reason, confidence: p.confidence, score: priorityScore(rank?.weight ?? 1, p.confidence) + (weak.has(c.id) ? WEAK_BOOST : 0) };
    })
    .sort((a, b) => b.score - a.score || (a.chapter.id < b.chapter.id ? -1 : 1));
  const perSubject = new Map<SubjectId, number>();
  const out: FixItem[] = [];
  for (const x of scored) {
    const used = perSubject.get(x.chapter.subject) ?? 0;
    if (used >= 2) continue;
    perSubject.set(x.chapter.subject, used + 1);
    out.push({ chapter: x.chapter, level: x.level, reason: x.reason, confidence: x.confidence });
    if (out.length === n) break;
  }
  return out;
}

export interface Pace {
  /** Chapters not yet read once. */
  left: number;
  daysLeft: number;
  /** First reads needed each week to finish by the date. */
  perWeek: number;
  /** First reads in the last 7 days. */
  lastWeek: number;
  /** "starting": less than a week of history, so no judgement yet. */
  state: "done" | "starting" | "on_track" | "behind" | "past";
}

export function readingPace(chapters: ChapterSeed[], progress: (id: string) => Prog, today: Day, finishBy: Day, since: Day): Pace {
  const mine = study(chapters, progress);
  const left = mine.filter((c) => progress(c.id).status === "not_started").length;
  const daysLeft = daysBetween(today, finishBy);
  const weekAgo = addDays(today, -6);
  const lastWeek = mine.filter((c) => {
    const on = progress(c.id).readOn;
    return !!on && on >= weekAgo && on <= today;
  }).length;
  const perWeek = left ? Math.ceil((left * 7) / Math.max(1, daysLeft)) : 0;
  const state = left === 0 ? "done" : daysLeft <= 0 ? "past" : daysBetween(since, today) < 6 ? "starting" : lastWeek >= perWeek ? "on_track" : "behind";
  return { left, daysLeft, perWeek, lastWeek, state };
}
