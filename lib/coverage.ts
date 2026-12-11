// Syllabus coverage and "chapters at risk". Pure, so the Guardian view can reuse it.

import type { ChapterSeed } from "@/data/chapters";
import type { SubjectId } from "@/data/subjects";
import { daysBetween, type Day } from "./dates";
import { LEVEL_WEIGHT, rankAll } from "./priority";
import type { ChapterStatus } from "./types";

export const STATUS_FRACTION: Record<ChapterStatus, number> = {
  not_started: 0,
  read: 0.4,
  revised: 0.6,
  practised: 0.8,
  confident: 1,
};

export interface ProgressView {
  status: ChapterStatus;
  confidence: number;
  hidden?: boolean;
}

export function activeChapters(chapters: ChapterSeed[], progress: (id: string) => ProgressView, subject?: SubjectId): ChapterSeed[] {
  return chapters.filter((c) => c.inSyllabus && !progress(c.id).hidden && (!subject || c.subject === subject));
}

/** Coverage 0–1 for a subject, weighted so High-priority chapters count most. */
export function coverage(chapters: ChapterSeed[], progress: (id: string) => ProgressView, subject?: SubjectId): number {
  const hidden = new Set(chapters.filter((c) => progress(c.id).hidden).map((c) => c.id));
  const ranks = rankAll(chapters, hidden);
  let got = 0;
  let total = 0;
  for (const c of activeChapters(chapters, progress, subject)) {
    const w = LEVEL_WEIGHT[ranks.get(c.id)?.level ?? "Low"];
    total += w;
    got += w * STATUS_FRACTION[progress(c.id).status];
  }
  return total ? got / total : 0;
}

/** Low confidence with the subject's exam within 14 days. */
export function atRisk(chapters: ChapterSeed[], progress: (id: string) => ProgressView, examDates: Record<SubjectId, Day>, today: Day): ChapterSeed[] {
  return activeChapters(chapters, progress).filter((c) => {
    const p = progress(c.id);
    const gap = daysBetween(today, examDates[c.subject]);
    return gap >= 0 && gap <= 14 && p.confidence <= 2 && p.status !== "confident";
  });
}

/** Chapters whose first read was due before today in the frozen baseline and still isn't done. */
export function behindPlan(chapters: ChapterSeed[], progress: (id: string) => ProgressView, baseline: Record<string, Day>, today: Day): ChapterSeed[] {
  return activeChapters(chapters, progress).filter((c) => {
    const due = baseline[`read:${c.id}`];
    return !!due && due < today && progress(c.id).status === "not_started";
  });
}
