// CLAT Bridge numbers. Everything here grows from board practice alone.

import type { ClatSkills, PaperAttempt } from "./types";

export const SKILL_IDS = ["assertionReason", "defendRefute", "passages", "data"] as const;
export type SkillId = (typeof SKILL_IDS)[number];

/** A meter is full after about six "Strong" ratings (or twice as many "OK" ones). */
export const SKILL_FULL = 18;

export interface SkillMeter {
  id: SkillId;
  /** 0–1 */
  level: number;
  /** How many papers she rated this skill on. */
  rated: number;
}

export function skillMeters(sources: { skills?: ClatSkills; deleted?: boolean }[]): SkillMeter[] {
  return SKILL_IDS.map((id) => {
    const vals = sources.filter((p) => !p.deleted && p.skills?.[id] !== undefined).map((p) => Math.max(0, Math.min(3, p.skills![id]!)));
    const points = vals.reduce((n, v) => n + v, 0);
    return { id, level: Math.min(1, points / SKILL_FULL), rated: vals.length };
  });
}

/** After the last board exam the Bridge turns into the "Next up: CLAT" hand-off. */
export function boardsOver(examDates: Record<string, string>, today: string): boolean {
  const last = Object.values(examDates).reduce((a, b) => (a > b ? a : b));
  return today > last;
}

export type { PaperAttempt };
