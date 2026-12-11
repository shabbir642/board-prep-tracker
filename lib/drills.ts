// Daily answer-writing drill. The app times her, records a self-check and tracks trends.
// It never grades or writes answers.

import type { ChapterSeed } from "@/data/chapters";
import type { SubjectId } from "@/data/subjects";
import type { Level } from "./priority";
import type { CustomQuestion, DrillAttempt, DrillRubric } from "./types";

export interface DrillQuestion {
  id: string;
  subject: SubjectId;
  chapterId?: string;
  text: string;
  marks: number;
  /** Papers it appeared in, e.g. "2025 61/1/1". */
  papers: string[];
  repeated: boolean;
  /** Added by her (not from the past-paper bank). */
  custom?: boolean;
}

const SUBJECT_ALIASES: Record<string, SubjectId> = {
  history: "history",
  geography: "geography",
  "political science": "polsci",
  polsci: "polsci",
  "pol sci": "polsci",
  politics: "polsci",
  english: "english",
  "english core": "english",
  economics: "economics",
};

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/^(flamingo|vistas|poem|poetry|prose)\s*[:\-]\s*/, "")
    .replace(/\(.*?\)/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Finds our chapter for a free-text chapter name from the question bank. */
export function matchChapter(name: string, subject: SubjectId, chapters: ChapterSeed[]): string | undefined {
  const pool = chapters.filter((c) => c.subject === subject);
  const direct = pool.find((c) => c.id === name);
  if (direct) return direct.id;
  // The full title, brackets and all, settles twins such as "International Trade (World)" / "(India)".
  const plain = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
  const titled = pool.filter((c) => plain(c.title) === plain(name));
  if (titled.length === 1) return titled[0].id;
  const n = norm(name);
  if (!n) return undefined;
  // Two chapters can share a name ("International Trade", World and India): then leave it untagged.
  const exact = pool.filter((c) => norm(c.title) === n || (c.short && norm(c.short) === n));
  if (exact.length === 1) return exact[0].id;
  if (exact.length > 1) return undefined;
  const contains = pool.filter((c) => norm(c.title).includes(n) || n.includes(norm(c.title)));
  if (contains.length === 1) return contains[0].id;
  // Fall back to word overlap, accepted only when one chapter clearly wins.
  const words = new Set(n.split(" ").filter((w) => w.length > 3));
  const scored = pool
    .map((c) => ({ id: c.id, hits: norm(c.title).split(" ").filter((w) => words.has(w)).length }))
    .filter((x) => x.hits > 0)
    .sort((a, b) => b.hits - a.hits);
  if (scored.length && (scored.length === 1 || scored[0].hits > scored[1].hits)) return scored[0].id;
  return undefined;
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** Short, stable fingerprint of a question's wording (FNV-1a, ignoring case and punctuation). */
function hashText(text: string): string {
  let h = 0x811c9dc5;
  for (const ch of text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}
const pick = (o: Record<string, unknown>, keys: string[]) => keys.map((k) => o[k]).find((v) => v !== undefined && v !== null);

/**
 * Reads the question bank file. Field names are matched loosely because the file was produced by
 * another tool; rows that can't be understood are dropped rather than guessed.
 */
export function normaliseSeed(raw: unknown, chapters: ChapterSeed[]): DrillQuestion[] {
  // Three shapes are accepted: a plain list, { questions: [...] }, or one list per subject
  // ({ "History": [...], "Economics": [...] }, the shape of the real past-paper file).
  const list: unknown[] = Array.isArray(raw)
    ? raw
    : Array.isArray((raw as { questions?: unknown })?.questions)
      ? (raw as { questions: unknown[] }).questions
      : raw && typeof raw === "object"
        ? Object.entries(raw as Record<string, unknown>).flatMap(([group, rows]) =>
            Array.isArray(rows) ? rows.map((r) => (r && typeof r === "object" && !("subject" in r) ? { ...r, subject: group } : r)) : [],
          )
        : [];
  const out: DrillQuestion[] = [];
  const seen = new Set<string>();
  list.forEach((row, i) => {
    if (!row || typeof row !== "object") return;
    const o = row as Record<string, unknown>;
    const subject = SUBJECT_ALIASES[str(pick(o, ["subject", "subjectId"])).toLowerCase()];
    const text = str(pick(o, ["question", "text", "prompt", "q"]));
    if (!subject || text.length < 5) return;
    const marksRaw = Number(pick(o, ["marks", "estimatedMarks", "estMarks", "mark"]));
    const marks = Number.isFinite(marksRaw) && marksRaw >= 1 && marksRaw <= 10 ? Math.round(marksRaw) : 3;
    const papersRaw = pick(o, ["papers", "askedIn", "appearedIn", "sources", "paper"]);
    const papers = Array.isArray(papersRaw) ? papersRaw.map((p) => String(p)) : typeof papersRaw === "string" && papersRaw ? [papersRaw] : [];
    // No id in the file: make one from the words, so it stays the same if the file is reordered
    // or grows. Her drill history and any chapter she re-tags hang off this id.
    let id = str(pick(o, ["id", "qid"])) || `${subject}-${hashText(text)}`;
    if (seen.has(id)) id = `${id}-${i + 1}`;
    seen.add(id);
    const chapterName = str(pick(o, ["chapterId", "chapter", "chapterTitle", "topic"]));
    out.push({
      id,
      subject,
      chapterId: chapterName ? matchChapter(chapterName, subject, chapters) : undefined,
      text,
      marks,
      papers,
      repeated: pick(o, ["repeatedAcrossYears", "repeated", "repeats"]) === true,
    });
  });
  return out;
}

/** Applies her edits (chapter or marks) and adds her own questions. */
export function mergeQuestions(seed: DrillQuestion[], custom: CustomQuestion[]): DrillQuestion[] {
  const live = custom.filter((c) => !c.deleted);
  const overrides = new Map(live.filter((c) => c.override).map((c) => [c.id, c]));
  const merged = seed.map((q) => {
    const o = overrides.get(q.id);
    return o ? { ...q, chapterId: o.chapterId, marks: o.marks, subject: o.subject } : q;
  });
  for (const c of live) {
    if (!c.override) merged.push({ id: c.id, subject: c.subject, chapterId: c.chapterId, text: c.text, marks: c.marks, papers: [], repeated: false, custom: true });
  }
  return merged;
}

/** About 2 minutes a mark, inside the 15-minute drill. */
export function drillMinutes(marks: number): number {
  return Math.max(3, Math.min(15, Math.round(marks * 2)));
}

export function wordGuide(marks: number): string {
  if (marks <= 1) return "one or two lines";
  if (marks === 2) return "40–60 words";
  if (marks === 3) return "60–80 words";
  if (marks === 4) return "100–120 words";
  if (marks === 5) return "120–150 words";
  if (marks <= 7) return "150–180 words";
  return "300–350 words";
}

export function answerType(marks: number): string {
  if (marks <= 3) return `${marks}-mark short answer`;
  if (marks >= 6) return `${marks}-mark long answer`;
  return `${marks}-mark answer`;
}

/** 0–100 from her self-check. Checking the marking scheme is a habit, not part of the score. */
export function rubricScore(r: DrillRubric): number {
  const kp = Math.max(0, Math.min(3, r.keyPoints));
  return Math.round((kp / 3) * 40 + (r.withinLimit ? 20 : 0) + (r.structure ? 20 : 0) + (r.terms ? 20 : 0));
}

export const LOW_DRILL_SCORE = 50;

export interface PickInput {
  questions: DrillQuestion[];
  subject: SubjectId;
  date: string;
  attempts: Pick<DrillAttempt, "questionId" | "date" | "marks" | "subject">[];
  level: (chapterId: string) => Level | undefined;
  starred: (chapterId: string) => boolean;
  /** Skip this many of the best candidates ("try a different question"). */
  skip?: number;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Ranks the questions for a subject: unseen first, repeated-across-years first, high priority first. */
export function rankDrills(i: PickInput): DrillQuestion[] {
  const pool = i.questions.filter((q) => q.subject === i.subject);
  const lastDone = new Map<string, string>();
  for (const a of i.attempts) if (!lastDone.has(a.questionId) || lastDone.get(a.questionId)! < a.date) lastDone.set(a.questionId, a.date);
  const lastMarks = [...i.attempts].filter((a) => a.subject === i.subject).sort((a, b) => (a.date < b.date ? 1 : -1))[0]?.marks;
  const score = (q: DrillQuestion) => {
    let s = 0;
    if (!lastDone.has(q.id)) s += 100;
    if (q.repeated) s += 30;
    const lvl = q.chapterId ? i.level(q.chapterId) : undefined;
    s += lvl === "High" ? 20 : lvl === "Medium" ? 10 : 0;
    if (q.chapterId && i.starred(q.chapterId)) s += 8;
    // Mix the types: lean away from the mark value she drilled last time.
    if (lastMarks !== undefined && q.marks !== lastMarks) s += 6;
    s += (hash(`${i.date}:${q.id}`) % 100) / 100; // stable daily tie-break
    return s;
  };
  return pool
    .map((q) => ({ q, s: score(q), last: lastDone.get(q.id) ?? "" }))
    .sort((a, b) => b.s - a.s || (a.last < b.last ? -1 : a.last > b.last ? 1 : 0) || (a.q.id < b.q.id ? -1 : 1))
    .map((x) => x.q);
}

export function pickDrill(i: PickInput): DrillQuestion | undefined {
  const ranked = rankDrills(i);
  return ranked.length ? ranked[(i.skip ?? 0) % ranked.length] : undefined;
}

/** Average rubric score per subject over her most recent attempts. */
export function drillAverage(attempts: Pick<DrillAttempt, "subject" | "score" | "date">[], subject: SubjectId, last = 5): number | undefined {
  const mine = attempts.filter((a) => a.subject === subject).sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, last);
  return mine.length ? Math.round(mine.reduce((n, a) => n + a.score, 0) / mine.length) : undefined;
}
