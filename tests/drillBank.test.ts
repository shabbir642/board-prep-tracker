import { describe, expect, it } from "vitest";
import { CHAPTERS } from "@/data/chapters";
import seed from "@/data/drillQuestions.json";
import { SUBJECT_IDS } from "@/data/subjects";
import { normaliseSeed } from "@/lib/drills";
import { filterBank, quickQuestions } from "@/lib/testModel";

// The real past-paper question file, as dropped into data/drillQuestions.json.
const bank = normaliseSeed(seed, CHAPTERS);
const rows = Object.entries(seed as Record<string, unknown>).flatMap(([, v]) => (Array.isArray(v) ? v : [])) as { chapter: string; subject: string }[];

describe("the past-paper question bank", () => {
  it("reads every question in the file", () => {
    expect(rows.length).toBeGreaterThan(50);
    expect(bank).toHaveLength(rows.length);
  });

  it("covers all five subjects", () => {
    for (const s of SUBJECT_IDS) expect(bank.filter((q) => q.subject === s).length, s).toBeGreaterThan(0);
  });

  it("gives every question a unique id that doesn't depend on its place in the file", () => {
    expect(new Set(bank.map((q) => q.id)).size).toBe(bank.length);
    const reversed = normaliseSeed(Object.fromEntries(Object.entries(seed as Record<string, unknown>).map(([k, v]) => [k, Array.isArray(v) ? [...v].reverse() : v])), CHAPTERS);
    expect(new Set(reversed.map((q) => q.id))).toEqual(new Set(bank.map((q) => q.id)));
  });

  it("keeps marks sensible and the papers each question was asked in", () => {
    for (const q of bank) {
      expect(q.marks).toBeGreaterThanOrEqual(1);
      expect(q.marks).toBeLessThanOrEqual(10);
    }
    expect(bank.filter((q) => q.papers.length > 0).length).toBe(bank.length);
    expect(bank.some((q) => q.repeated)).toBe(true);
  });

  it("matches every question to one of our chapters", () => {
    const names = [...new Set(rows.filter((r, i) => !bank[i].chapterId).map((r) => `${r.subject}: ${r.chapter}`))];
    expect(names, "chapter names in the file that match no chapter").toEqual([]);
    for (const q of bank) if (q.chapterId) expect(CHAPTERS.find((c) => c.id === q.chapterId)?.subject).toBe(q.subject);
  });

  it("feeds the Guardian's quick test: repeated questions first, from that chapter only", () => {
    const withChapter = bank.find((q) => q.repeated && q.chapterId)!;
    const pool = filterBank(bank, withChapter.subject, withChapter.chapterId);
    expect(pool[0].repeated).toBe(true);
    let n = 0;
    const qs = quickQuestions(bank, withChapter.subject, withChapter.chapterId!, () => `q${++n}`);
    expect(qs.length).toBeGreaterThan(0);
    expect(qs.length).toBeLessThanOrEqual(5);
    for (const q of qs) expect(pool.some((b) => b.id === q.bankId)).toBe(true);
  });
});
