// Streak with one free rest day a week: a single missed day in a week never breaks it.

import { addDays, eachDay, weekStart, type Day } from "./dates";

export type DayState = "studied" | "rest" | "missed" | "pending";

export interface StreakResult {
  current: number;
  best: number;
  /** One entry per day from the start date to today. */
  history: { day: Day; state: DayState }[];
  /** True when this week's free rest day has already been used. */
  restUsedThisWeek: boolean;
}

export function computeStreak(studied: ReadonlySet<Day>, today: Day, since: Day): StreakResult {
  const history: { day: Day; state: DayState }[] = [];
  const restWeeks = new Set<Day>();
  let run = 0;
  let best = 0;
  if (since > today) return { current: 0, best: 0, history, restUsedThisWeek: false };

  for (const d of eachDay(since, today)) {
    if (studied.has(d)) {
      run++;
      best = Math.max(best, run);
      history.push({ day: d, state: "studied" });
      continue;
    }
    if (d === today) {
      // Today isn't over: it neither counts nor breaks anything yet.
      history.push({ day: d, state: "pending" });
      continue;
    }
    const wk = weekStart(d);
    if (run > 0 && !restWeeks.has(wk)) {
      restWeeks.add(wk);
      history.push({ day: d, state: "rest" });
    } else {
      run = 0;
      history.push({ day: d, state: "missed" });
    }
  }
  return { current: run, best, history, restUsedThisWeek: restWeeks.has(weekStart(today)) };
}

/** Days missed in a row up to yesterday (0 when she studied yesterday). */
export function missedRun(studied: ReadonlySet<Day>, today: Day, since: Day): number {
  let n = 0;
  for (let d = addDays(today, -1); d >= since; d = addDays(d, -1)) {
    if (studied.has(d)) break;
    n++;
  }
  return n;
}
