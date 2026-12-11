// Shared record types. Every synced record carries id, updatedAt (ms, client clock) and an
// optional deleted tombstone; the sync layer relies on exactly those three fields.

import type { SubjectId } from "@/data/subjects";
import type { Day } from "./dates";

export interface Synced {
  id: string;
  updatedAt: number;
  deleted?: boolean;
}

export type ChapterStatus = "not_started" | "read" | "revised" | "practised" | "confident";
export const STATUS_ORDER: ChapterStatus[] = ["not_started", "read", "revised", "practised", "confident"];
export const STATUS_LABEL: Record<ChapterStatus, string> = {
  not_started: "Not started",
  read: "Read once",
  revised: "Revised",
  practised: "Practised PYQs",
  confident: "Confident",
};

export interface ChapterProgress extends Synced {
  /** id = chapter id */
  status: ChapterStatus;
  confidence: number; // 1–5
  notes: string;
  hidden?: boolean;
  lowPriority?: boolean;
  readOn?: Day;
}

export type TaskKind =
  | "first_read"
  | "revise"
  | "practise"
  | "final_pass"
  | "mock"
  | "check_paper"
  | "weak_fix"
  | "quick_revision"
  | "drill"
  | "writing"
  | "map"
  | "reading"
  | "numericals"
  | "notes"
  | "exam_eve"
  | "exam"
  | "test"
  | "clat";

export type TaskStatus = "todo" | "done" | "partial" | "skipped";
export type SkipReason = "tired" | "hard" | "no_time" | "no_mood";
export const SKIP_REASONS: { id: SkipReason; label: string }[] = [
  { id: "tired", label: "Too tired" },
  { id: "hard", label: "Too hard" },
  { id: "no_time", label: "No time" },
  { id: "no_mood", label: "Didn't feel like it" },
];

export interface PlanTask extends Synced {
  /** Deterministic: the same piece of work keeps its id when the plan is regenerated. */
  date: Day;
  kind: TaskKind;
  subject: SubjectId;
  chapterId?: string;
  paperId?: string;
  testId?: string;
  /** Revision pass number (1–3) where relevant. */
  pass?: number;
  /** What to do, e.g. "First read + mark key terms". */
  action: string;
  /** Extra label when there is no chapter, e.g. "Notice" for a writing format. */
  label?: string;
  minutes: number;
  status: TaskStatus;
  skipReason?: SkipReason;
  doneAt?: number;
  minutesSpent?: number;
  /** Optional items (CLAT Bridge) never count against the board plan. */
  optional?: boolean;
  /** Set when a missed task was moved forward by a reflow. */
  movedFrom?: Day;
  order: number;
}

/** Snapshot of one day: what was planned and what happened. Shared with the Guardian. */
export interface DayLog extends Synced {
  /** id = date */
  date: Day;
  planned: number;
  plannedMinutes: number;
  done: number;
  partial: number;
  skipped: number;
  /** Minutes logged from tasks and focus sessions, by subject. */
  minutesBySubject: Partial<Record<SubjectId, number>>;
  /** Hours she entered in the evening check-in, if any. */
  hoursReported?: number;
  restDay?: boolean;
  lighter?: boolean;
}

/** Private to her: day-level mood and sleep. The Guardian only ever gets weekly averages. */
export interface CheckinPrivate extends Synced {
  /** id = date */
  date: Day;
  mood?: number; // 1–5
  sleepAt?: string; // "23:15"
  wakeAt?: string; // "07:00"
}

export interface Reflection extends Synced {
  date: Day;
  kind: "hard_today" | "sunday_note" | "weekly_review" | "note";
  text: string;
  shared: boolean;
}

export interface FocusSession extends Synced {
  date: Day;
  taskId?: string;
  subject?: SubjectId;
  minutes: number;
  startedAt: number;
}

export type PaperStatus = "todo" | "attempted" | "checked";

export interface ClatSkills {
  /** Each 0–3: how she did on that question type. */
  assertionReason?: number;
  defendRefute?: number;
  passages?: number;
  data?: number;
}

export interface PaperAttempt extends Synced {
  paperId: string;
  subject: SubjectId;
  date: Day;
  status: PaperStatus;
  marks?: number;
  maxMarks: number;
  minutesTaken?: number;
  weakChapters: string[];
  skills?: ClatSkills;
}

export interface DrillRubric {
  keyPoints: number; // 0–3
  withinLimit: boolean;
  structure: boolean;
  terms: boolean;
  checkedScheme: boolean;
}

export interface DrillAttempt extends Synced {
  questionId: string;
  subject: SubjectId;
  chapterId?: string;
  date: Day;
  marks: number;
  secondsTaken: number;
  rubric: DrillRubric;
  /** 0–100 */
  score: number;
  hasPhoto?: boolean;
}

/** Her own drill question, or an edit to a seed question's chapter or marks. */
export interface CustomQuestion extends Synced {
  /** For an override, id = the seed question id. */
  override?: boolean;
  subject: SubjectId;
  chapterId?: string;
  marks: number;
  text: string;
}

export type ChecklistKind = "map" | "writing" | "reading" | "numericals" | "exam_eve" | "exam_admin" | "focus_setup";

export interface ChecklistItem extends Synced {
  kind: ChecklistKind;
  subject?: SubjectId;
  /** Stable key within its kind, e.g. a writing format name or "admit-card". */
  key: string;
  label: string;
  done: boolean;
  count: number;
  note?: string;
  date?: Day;
}

export interface CaNote extends Synced {
  date: Day;
  headline: string;
  learned: string;
  subject?: SubjectId;
  chapterId?: string;
}

export interface WeeklyReview extends Synced {
  /** id = week start (Monday) */
  weekStart: Day;
  answer: string;
  sundayNote: string;
  done: boolean;
}

export interface Nudge extends Synced {
  kind: "nudge" | "focus_suggestion";
  message: string;
  chapterId?: string;
  createdAt: number;
  seenAt?: number;
  accepted?: boolean;
  from?: string;
}

export interface WeakFix extends Synced {
  chapterId: string;
  since: Day;
  source: "paper" | "drill" | "test";
  done?: boolean;
}

export interface Settings {
  name: string;
  onboarded: boolean;
  hoursPerDay: number;
  examDates: Record<SubjectId, Day>;
  /** True once she has entered or confirmed real dates. */
  examDatesConfirmed: boolean;
  planStart: Day;
  prepDeadline: Day;
  firstExam: Day;
  mocksPerSubject: number;
  targets: Record<SubjectId, number>; // target %
  feltPrepared: Record<SubjectId, number>; // 1–5 from onboarding
  theme: "system" | "light" | "dark";
  nudges: boolean;
  clat: boolean;
  clatDate?: Day;
  pomodoro: { focus: number; rest: number };
  lightDays: Day[];
  restDays: Day[];
  /** First-planned dates for chapter work, frozen at onboarding or a plan reset. */
  baseline: Record<string, Day>;
  baselineAt?: Day;
  inviteCardDismissed?: boolean;
  focusSetupDone?: boolean;
  brotherName: string;
}
