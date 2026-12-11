// Chapter priority from past-paper weightage.
//
// Rules: within a subject, the top third by appearances is High, the middle third Medium and the
// bottom third Low. A chapter with 3 or more repeats is bumped up one level. Rows that appear in
// every paper are always High. Rows the matcher under-counts never drop below Medium.

import type { ChapterSeed } from "@/data/chapters";

export type Level = "High" | "Medium" | "Low";

const ORDER: Level[] = ["Low", "Medium", "High"];

export function bump(level: Level): Level {
  return ORDER[Math.min(ORDER.indexOf(level) + 1, 2)];
}

export interface ChapterPriority {
  level: Level;
  /** Numeric weight: level first, then appearances and repeats within the level. */
  weight: number;
  /** "★ repeated across years" */
  starred: boolean;
}

/**
 * Levels for one subject's chapters. Out-of-syllabus and hidden chapters are left out of the
 * ranking so they don't push real chapters into a lower third.
 */
export function rankSubject(chapters: ChapterSeed[], hidden: ReadonlySet<string> = new Set()): Map<string, ChapterPriority> {
  const out = new Map<string, ChapterPriority>();
  const active = chapters.filter((c) => c.inSyllabus && !hidden.has(c.id));
  const counted = active.filter((c) => !c.always && c.appearances !== null);
  const sorted = [...counted].sort((a, b) => (b.appearances ?? 0) - (a.appearances ?? 0));
  const n = sorted.length;
  const highCount = Math.ceil(n / 3);
  const mediumCount = Math.ceil((n - highCount) / 2);
  const maxApp = Math.max(1, ...sorted.map((c) => c.appearances ?? 0));

  sorted.forEach((c, i) => {
    let level: Level = i < highCount ? "High" : i < highCount + mediumCount ? "Medium" : "Low";
    if (c.repeats >= 3) level = bump(level);
    if (c.floorMedium && level === "Low") level = "Medium";
    out.set(c.id, {
      level,
      weight: ORDER.indexOf(level) + 1 + (c.appearances ?? 0) / maxApp * 0.9 + Math.min(c.repeats, 5) * 0.02,
      starred: c.repeats >= 2,
    });
  });

  for (const c of active) {
    if (c.always) out.set(c.id, { level: "High", weight: 4, starred: true });
  }
  for (const c of chapters) {
    if (!out.has(c.id)) out.set(c.id, { level: "Low", weight: 0, starred: false });
  }
  return out;
}

export function rankAll(chapters: ChapterSeed[], hidden: ReadonlySet<string> = new Set()): Map<string, ChapterPriority> {
  const out = new Map<string, ChapterPriority>();
  const subjects = new Set(chapters.map((c) => c.subject));
  for (const s of subjects) {
    for (const [id, p] of rankSubject(chapters.filter((c) => c.subject === s), hidden)) out.set(id, p);
  }
  return out;
}

/** Plan priority = past-paper weight × (6 − her confidence in the chapter). Confidence is 1–5. */
export function priorityScore(weight: number, confidence: number): number {
  const c = Math.max(1, Math.min(5, Math.round(confidence)));
  return weight * (6 - c);
}

/** Coverage weights for the "syllabus coverage %" figure: High counts most. */
export const LEVEL_WEIGHT: Record<Level, number> = { High: 3, Medium: 2, Low: 1 };
