// Settings defaults and assembly, with no browser code, so the server can build the same
// Settings object from synced rows that her tablet builds from its local store.

import { DEFAULT_DATES, PLACEHOLDER_EXAM_DATE, SUBJECT_IDS, type SubjectId } from "@/data/subjects";
import type { Settings } from "./types";

const each = <T,>(v: T): Record<SubjectId, T> => Object.fromEntries(SUBJECT_IDS.map((s) => [s, v])) as Record<SubjectId, T>;

export const DEFAULT_SETTINGS: Settings = {
  name: "",
  onboarded: false,
  hoursPerDay: 5,
  examDates: each(PLACEHOLDER_EXAM_DATE),
  examDatesConfirmed: false,
  planStart: DEFAULT_DATES.planStart,
  prepDeadline: DEFAULT_DATES.prepDeadline,
  firstExam: DEFAULT_DATES.firstExam,
  mocksPerSubject: 6,
  targets: each(80),
  feltPrepared: each(3),
  theme: "system",
  nudges: true,
  clat: true,
  pomodoro: { focus: 25, rest: 5 },
  lightDays: [],
  restDays: [],
  baseline: {},
  brotherName: "Bhai",
};

const EXTRA_KEYS = new Set(["clatDate", "baselineAt", "inviteCardDismissed", "focusSetupDone"]);

/** Settings are stored one key per record, so two devices editing different settings never clash. */
export function settingsFromRows(rows: readonly { id: string; value?: unknown; deleted?: boolean }[]): Settings {
  const value = { ...DEFAULT_SETTINGS } as Record<string, unknown>;
  for (const r of rows) {
    if (r.deleted) continue;
    if (Object.hasOwn(DEFAULT_SETTINGS, r.id) || EXTRA_KEYS.has(r.id)) value[r.id] = r.value;
  }
  return value as unknown as Settings;
}
