// Burnout guard and sleep maths. Caring, never alarming: these only ever suggest a lighter day.

import { addDays, type Day } from "./dates";

export interface MoodEntry {
  date: Day;
  mood?: number; // 1–5
}
export interface LoadEntry {
  date: Day;
  planned: number;
  done: number;
  partial: number;
}

export type LighterReason = "low_mood" | "skipping" | null;

export const LOW_MOOD = 2;

/** Low mood three days in a row, ending today or yesterday. */
export function lowMoodStreak(moods: MoodEntry[], today: Day): boolean {
  const by = new Map(moods.filter((m) => m.mood !== undefined).map((m) => [m.date, m.mood!]));
  for (const end of [today, addDays(today, -1)]) {
    const three = [0, 1, 2].map((i) => by.get(addDays(end, -i)));
    if (three.every((m) => m !== undefined && m <= LOW_MOOD)) return true;
  }
  return false;
}

/** Most tasks skipped or left undone on each of the last two days. */
export function skippingMost(load: LoadEntry[], today: Day): boolean {
  const by = new Map(load.map((l) => [l.date, l]));
  return [1, 2].every((i) => {
    const l = by.get(addDays(today, -i));
    if (!l || l.planned === 0) return false;
    return l.done + l.partial * 0.5 < l.planned / 2;
  });
}

export function lighterDayReason(moods: MoodEntry[], load: LoadEntry[], today: Day): LighterReason {
  if (lowMoodStreak(moods, today)) return "low_mood";
  if (skippingMost(load, today)) return "skipping";
  return null;
}

/** Hours slept from a bedtime and a wake time ("23:15", "07:00"), across midnight if needed. */
export function sleepHours(sleepAt?: string, wakeAt?: string): number | undefined {
  if (!sleepAt || !wakeAt) return undefined;
  const mins = (s: string) => {
    const [h, m] = s.split(":").map(Number);
    return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : NaN;
  };
  const a = mins(sleepAt);
  const b = mins(wakeAt);
  if (Number.isNaN(a) || Number.isNaN(b)) return undefined;
  const diff = (b - a + 1440) % 1440;
  return Math.round((diff / 60) * 10) / 10;
}

export function average(nums: (number | undefined)[]): number | undefined {
  const xs = nums.filter((n): n is number => typeof n === "number" && Number.isFinite(n));
  if (!xs.length) return undefined;
  return Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10;
}
