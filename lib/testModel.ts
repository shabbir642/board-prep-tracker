// Tests the Guardian sets: shapes, validation, MCQ marking and scoring. Pure, so the server, both
// apps and the unit tests all use the same rules. Nothing here generates questions: a test is only
// ever built from the question bank and what the Guardian types.

import type { SubjectId } from "@/data/subjects";
import { SUBJECT_IDS } from "@/data/subjects";
import { isValidDay, type Day } from "./dates";

export type QuestionType = "mcq" | "short" | "long" | "source";

export interface TestQuestion {
  id: string;
  type: QuestionType;
  text: string;
  marks: number;
  /** MCQ only: exactly four options. */
  options?: string[];
  wordLimit?: number;
  /** A source/case-based question is a passage with sub-questions, each marked on its own. */
  passage?: string;
  parts?: { id: string; text: string; marks: number }[];
  /** Bank question this came from, if any. */
  bankId?: string;
  chapterId?: string;
}

export interface TestSpec {
  title: string;
  subject: SubjectId;
  chapterIds: string[];
  minutes: number;
  due: Day;
  note?: string;
  questions: TestQuestion[];
}

/** Hidden from her until the test is returned. Keyed by question id, or part id for a source question. */
export type AnswerKey = Record<string, { correct?: number; points?: string }>;

export interface Answer {
  text?: string;
  choice?: number;
  photos?: string[];
}
/** Keyed by question id, or part id for a source question. */
export type Answers = Record<string, Answer>;

export interface Marking {
  perQuestion: Record<string, { marks?: number; comment?: string }>;
  overall?: string;
  improve?: string;
}

export type TestStatus = "draft" | "assigned" | "in_progress" | "submitted" | "returned";

export interface McqResult {
  score: number;
  max: number;
  /** Question id → was it right. Part of the key, so only shared after return. */
  correct: Record<string, boolean>;
}

/** What an app receives for one test. `key`, `marking` and `mcq.correct` are absent for her until returned. */
export interface TestView {
  id: string;
  status: TestStatus;
  isTemplate: boolean;
  spec: TestSpec;
  answers: Answers;
  key?: AnswerKey;
  marking?: Marking;
  mcq?: { score: number; max: number; correct?: Record<string, boolean> };
  createdAt: number;
  updatedAt: number;
  assignedAt?: number;
  startedAt?: number;
  submittedAt?: number;
  returnedAt?: number;
  timeUsedSec?: number;
  autoSubmitted?: boolean;
  late?: boolean;
}

export const LIMITS = {
  title: 120,
  note: 600,
  questions: 40,
  text: 4000,
  passage: 8000,
  option: 300,
  points: 4000,
  answer: 12_000,
  comment: 1000,
  photosPerAnswer: 6,
  photosPerTest: 30,
  photoBytes: 600_000,
  minMinutes: 5,
  maxMinutes: 240,
  maxMarks: 20,
} as const;

/** Every answerable unit of a test: a question, or each part of a source question. */
export interface Slot {
  id: string;
  questionId: string;
  type: QuestionType;
  marks: number;
  text: string;
}

export function slots(spec: Pick<TestSpec, "questions">): Slot[] {
  const out: Slot[] = [];
  for (const q of spec.questions) {
    if (q.type === "source") for (const p of q.parts ?? []) out.push({ id: p.id, questionId: q.id, type: "source", marks: p.marks, text: p.text });
    else out.push({ id: q.id, questionId: q.id, type: q.type, marks: q.marks, text: q.text });
  }
  return out;
}

export function totalMarks(spec: Pick<TestSpec, "questions">): number {
  return slots(spec).reduce((n, s) => n + s.marks, 0);
}

const str = (v: unknown, max: number): string | null => (typeof v === "string" && v.length <= max ? v : null);
const int = (v: unknown, min: number, max: number): number | null => (typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null);
const ID = /^[A-Za-z0-9_:.-]{1,80}$/;

/** Returns a clean copy of a spec, or a reason it can't be saved. `strict` is used when assigning. */
export function cleanSpec(raw: unknown, strict: boolean): { spec: TestSpec } | { error: string } {
  const r = raw as Partial<TestSpec> | null;
  if (!r || typeof r !== "object") return { error: "That test couldn't be read." };
  const title = str(r.title, LIMITS.title)?.trim() ?? "";
  if (strict && !title) return { error: "Give the test a title." };
  if (!SUBJECT_IDS.includes(r.subject as SubjectId)) return { error: "Choose a subject." };
  const minutes = int(r.minutes, LIMITS.minMinutes, LIMITS.maxMinutes);
  if (minutes === null) return { error: `The time limit should be ${LIMITS.minMinutes} to ${LIMITS.maxMinutes} minutes.` };
  if (!isValidDay(r.due)) return { error: "Choose a due date." };
  const note = str(r.note ?? "", LIMITS.note);
  if (note === null) return { error: "The note is too long." };
  const chapterIds = Array.isArray(r.chapterIds) ? r.chapterIds.filter((c): c is string => typeof c === "string" && ID.test(c)).slice(0, 30) : [];
  if (!Array.isArray(r.questions) || r.questions.length > LIMITS.questions) return { error: `A test can have up to ${LIMITS.questions} questions.` };
  if (strict && r.questions.length === 0) return { error: "Add at least one question." };

  const seen = new Set<string>();
  const fresh = (id: unknown): id is string => typeof id === "string" && ID.test(id) && !seen.has(id) && !!seen.add(id);
  const questions: TestQuestion[] = [];
  for (const [i, q] of r.questions.entries()) {
    const n = `Question ${i + 1}`;
    if (!q || typeof q !== "object" || !fresh(q.id)) return { error: `${n} couldn't be read.` };
    if (!["mcq", "short", "long", "source"].includes(q.type)) return { error: `${n} has an unknown type.` };
    const text = str(q.text, LIMITS.text)?.trim();
    if (text === undefined) return { error: `${n} is too long.` };
    const base = { id: q.id, type: q.type, text, bankId: str(q.bankId, 80) ?? undefined, chapterId: typeof q.chapterId === "string" && ID.test(q.chapterId) ? q.chapterId : undefined };
    if (q.type === "source") {
      const passage = str(q.passage ?? "", LIMITS.passage)?.trim();
      if (passage === undefined) return { error: `${n}: the passage is too long.` };
      if (strict && !passage) return { error: `${n} needs its passage.` };
      const parts: NonNullable<TestQuestion["parts"]> = [];
      for (const p of Array.isArray(q.parts) ? q.parts.slice(0, 8) : []) {
        const pt = str(p?.text, LIMITS.text)?.trim();
        const pm = int(p?.marks, 1, LIMITS.maxMarks);
        if (!p || !fresh(p.id) || pt === undefined || pm === null) return { error: `${n} has a sub-question that couldn't be read.` };
        if (strict && !pt) return { error: `${n} has an empty sub-question.` };
        parts.push({ id: p.id, text: pt, marks: pm });
      }
      if (strict && !parts.length) return { error: `${n} needs at least one sub-question.` };
      questions.push({ ...base, passage, parts, marks: parts.reduce((s, p) => s + p.marks, 0) });
      continue;
    }
    if (strict && !text) return { error: `${n} is empty.` };
    const marks = int(q.marks, 1, LIMITS.maxMarks);
    if (marks === null) return { error: `${n}: marks should be 1 to ${LIMITS.maxMarks}.` };
    if (q.type === "mcq") {
      const options = Array.isArray(q.options) ? q.options.map((o) => str(o, LIMITS.option)?.trim() ?? null) : [];
      if (options.length !== 4 || options.some((o) => o === null)) return { error: `${n} needs exactly four options.` };
      if (strict && options.some((o) => !o)) return { error: `${n} has an empty option.` };
      questions.push({ ...base, marks, options: options as string[] });
      continue;
    }
    const wordLimit = q.wordLimit === undefined || q.wordLimit === null ? undefined : int(q.wordLimit, 10, 2000);
    if (wordLimit === null) return { error: `${n}: the word limit should be 10 to 2000.` };
    questions.push({ ...base, marks, wordLimit });
  }
  return { spec: { title, subject: r.subject as SubjectId, chapterIds, minutes, due: r.due as Day, note: note.trim() || undefined, questions } };
}

/** Keeps only key entries that belong to the spec. With `strict`, every MCQ must have its correct option. */
export function cleanKey(raw: unknown, spec: TestSpec, strict: boolean): { key: AnswerKey } | { error: string } {
  const r = (raw && typeof raw === "object" ? raw : {}) as AnswerKey;
  const key: AnswerKey = {};
  for (const s of slots(spec)) {
    const k = r[s.id];
    const entry: AnswerKey[string] = {};
    if (s.type === "mcq") {
      const c = int(k?.correct, 0, 3);
      if (c === null) {
        if (strict) return { error: "Mark the correct option for every multiple-choice question." };
      } else entry.correct = c;
    }
    const points = str(k?.points ?? "", LIMITS.points);
    if (points === null) return { error: "A model answer is too long." };
    if (points.trim()) entry.points = points.trim();
    if (Object.keys(entry).length) key[s.id] = entry;
  }
  return { key };
}

/** Keeps only her answers that belong to the spec, within the size limits. */
export function cleanAnswers(raw: unknown, spec: TestSpec): Answers {
  const r = (raw && typeof raw === "object" ? raw : {}) as Answers;
  const out: Answers = {};
  let photos = 0;
  for (const s of slots(spec)) {
    const a = r[s.id];
    if (!a || typeof a !== "object") continue;
    const entry: Answer = {};
    if (s.type === "mcq") {
      const c = int(a.choice, 0, 3);
      if (c !== null) entry.choice = c;
    } else {
      if (typeof a.text === "string" && a.text) entry.text = a.text.slice(0, LIMITS.answer);
      const ids = Array.isArray(a.photos) ? a.photos.filter((p): p is string => typeof p === "string" && ID.test(p)).slice(0, LIMITS.photosPerAnswer) : [];
      const room = Math.max(0, LIMITS.photosPerTest - photos);
      if (ids.length && room) {
        entry.photos = ids.slice(0, room);
        photos += entry.photos.length;
      }
    }
    if (Object.keys(entry).length) out[s.id] = entry;
  }
  return out;
}

export function cleanMarking(raw: unknown, spec: TestSpec): Marking {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<Marking>;
  const per: Marking["perQuestion"] = {};
  for (const s of slots(spec)) {
    if (s.type === "mcq") continue; // multiple-choice is marked by the server, never by hand
    const m = r.perQuestion?.[s.id];
    if (!m) continue;
    const entry: Marking["perQuestion"][string] = {};
    if (typeof m.marks === "number" && Number.isFinite(m.marks)) entry.marks = Math.max(0, Math.min(s.marks, Math.round(m.marks * 2) / 2));
    if (typeof m.comment === "string" && m.comment.trim()) entry.comment = m.comment.trim().slice(0, LIMITS.comment);
    if (Object.keys(entry).length) per[s.id] = entry;
  }
  const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, LIMITS.comment) : undefined);
  return { perQuestion: per, overall: text(r.overall), improve: text(r.improve) };
}

/** Marks the multiple-choice questions. An unanswered question scores nothing. */
export function markMcqs(spec: TestSpec, key: AnswerKey, answers: Answers): McqResult {
  const out: McqResult = { score: 0, max: 0, correct: {} };
  for (const q of spec.questions) {
    if (q.type !== "mcq") continue;
    out.max += q.marks;
    const right = key[q.id]?.correct !== undefined && answers[q.id]?.choice === key[q.id]!.correct;
    out.correct[q.id] = right;
    if (right) out.score += q.marks;
  }
  return out;
}

/** Written questions still waiting for marks. Empty means the test can be returned. */
export function unmarked(spec: TestSpec, marking: Marking | undefined): Slot[] {
  return slots(spec).filter((s) => s.type !== "mcq" && marking?.perQuestion[s.id]?.marks === undefined);
}

export interface Score {
  marks: number;
  max: number;
  percent: number;
}

/** Final score of a returned test: multiple-choice plus the Guardian's marks. */
export function finalScore(t: Pick<TestView, "spec" | "marking" | "mcq">): Score {
  const max = totalMarks(t.spec);
  const written = slots(t.spec).reduce((n, s) => n + (s.type === "mcq" ? 0 : (t.marking?.perQuestion[s.id]?.marks ?? 0)), 0);
  const marks = written + (t.mcq?.score ?? 0);
  return { marks, max, percent: max ? Math.round((marks / max) * 100) : 0 };
}

/** Below this, the test's chapters get an extra revision slot in her plan. */
export const LOW_TEST_PERCENT = 50;

export function wordCount(text: string | undefined): number {
  return text?.trim() ? text.trim().split(/\s+/).length : 0;
}

// ---------- building a test from the bank ----------

export interface BankQuestion {
  id: string;
  subject: SubjectId;
  chapterId?: string;
  marks: number;
  text: string;
  repeated?: boolean;
}

/** Bank questions for a subject and (optionally) chapter: repeated (★) first, then by marks. */
export function filterBank(bank: BankQuestion[], subject: SubjectId, chapterId?: string): BankQuestion[] {
  return bank
    .filter((q) => q.subject === subject && (!chapterId || q.chapterId === chapterId))
    .sort((a, b) => Number(!!b.repeated) - Number(!!a.repeated) || a.marks - b.marks || (a.id < b.id ? -1 : 1));
}

export function fromBank(q: BankQuestion, id: string): TestQuestion {
  const marks = Math.max(1, Math.min(LIMITS.maxMarks, Math.round(q.marks) || 3));
  return { id, type: marks >= 5 ? "long" : "short", text: q.text, marks, bankId: q.id, chapterId: q.chapterId };
}

/** "Quick test on Chapter X": 3–5 bank questions from that chapter, ★ first, with a spread of marks. */
export function quickQuestions(bank: BankQuestion[], subject: SubjectId, chapterId: string, newId: () => string, count = 5): TestQuestion[] {
  const pool = filterBank(bank, subject, chapterId);
  const picked: BankQuestion[] = [];
  const marksSeen = new Map<number, number>();
  // First pass prefers a mix of marks; second pass fills up.
  for (const pass of [1, 2]) {
    for (const q of pool) {
      if (picked.length >= count) break;
      if (picked.includes(q)) continue;
      if (pass === 1 && (marksSeen.get(q.marks) ?? 0) >= 2) continue;
      picked.push(q);
      marksSeen.set(q.marks, (marksSeen.get(q.marks) ?? 0) + 1);
    }
  }
  return picked.map((q) => fromBank(q, newId()));
}

/** A sensible time limit for a set of questions: about 2 minutes a mark, in 5-minute steps. */
export function suggestMinutes(spec: Pick<TestSpec, "questions">): number {
  const m = Math.ceil((totalMarks(spec) * 2) / 5) * 5;
  return Math.max(10, Math.min(LIMITS.maxMinutes, m));
}
