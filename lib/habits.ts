// Weekly mood and sleep averages. Day-level mood and sleep are private to her; the Guardian only
// ever gets these weekly numbers, and only once a week has enough entries that an "average"
// doesn't give a single day away. The server and her own preview both use this function.

import { average, sleepHours } from "./burnout";
import { addDays, weekStart, type Day } from "./dates";

export interface HabitEntry {
  date: Day;
  mood?: number;
  sleepAt?: string;
  wakeAt?: string;
  deleted?: boolean;
}

export interface HabitWeek {
  weekStart: Day;
  /** 1–5, or undefined when there are too few check-ins to average. */
  moodAvg?: number;
  /** Hours, or undefined when there are too few entries. */
  sleepAvg?: number;
  moodDays: number;
  sleepDays: number;
}

/** Fewer entries than this in a week and no average is shown. */
export const MIN_DAYS_FOR_AVERAGE = 3;

export function weeklyHabits(entries: HabitEntry[], today: Day, weeks = 2): HabitWeek[] {
  const out: HabitWeek[] = [];
  for (let w = 0; w < weeks; w++) {
    const ws = addDays(weekStart(today), -7 * w);
    const we = addDays(ws, 6);
    const mine = entries.filter((e) => !e.deleted && e.date >= ws && e.date <= we && e.date <= today);
    const moods = mine.map((e) => e.mood).filter((m): m is number => typeof m === "number");
    const sleeps = mine.map((e) => sleepHours(e.sleepAt, e.wakeAt)).filter((h): h is number => typeof h === "number");
    out.push({
      weekStart: ws,
      moodAvg: moods.length >= MIN_DAYS_FOR_AVERAGE ? average(moods) : undefined,
      sleepAvg: sleeps.length >= MIN_DAYS_FOR_AVERAGE ? average(sleeps) : undefined,
      moodDays: moods.length,
      sleepDays: sleeps.length,
    });
  }
  return out;
}

export const MOOD_WORD = ["", "Low", "A bit low", "Okay", "Good", "Great"];
