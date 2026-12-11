import { describe, expect, it } from "vitest";
import { cleanAnswers, cleanMarking, cleanSpec, filterBank, finalScore, markMcqs, quickQuestions, slots, suggestMinutes, totalMarks, unmarked, wordCount, type BankQuestion, type TestSpec } from "@/lib/testModel";

const spec: TestSpec = {
  title: "T",
  subject: "history",
  chapterIds: [],
  minutes: 20,
  due: "2026-12-20",
  questions: [
    { id: "a", type: "mcq", text: "Q", marks: 1, options: ["w", "x", "y", "z"] },
    { id: "b", type: "mcq", text: "Q", marks: 2, options: ["w", "x", "y", "z"] },
    { id: "c", type: "long", text: "Q", marks: 8 },
    { id: "d", type: "source", text: "", marks: 0, passage: "P", parts: [{ id: "d1", text: "x", marks: 1 }, { id: "d2", text: "y", marks: 2 }] },
  ],
};

describe("MCQ auto-marking", () => {
  const key = { a: { correct: 1 }, b: { correct: 3 } };
  it("gives marks only for the right option", () => {
    expect(markMcqs(spec, key, { a: { choice: 1 }, b: { choice: 0 } })).toEqual({ score: 1, max: 3, correct: { a: true, b: false } });
    expect(markMcqs(spec, key, { a: { choice: 1 }, b: { choice: 3 } }).score).toBe(3);
  });
  it("scores an unanswered question as wrong, and a question with no key as wrong", () => {
    expect(markMcqs(spec, key, {}).score).toBe(0);
    expect(markMcqs(spec, {}, { a: { choice: 0 } }).correct.a).toBe(false);
  });
  it("ignores written questions", () => {
    expect(markMcqs(spec, key, { c: { choice: 1 } as never }).max).toBe(3);
  });
});

describe("scoring", () => {
  it("adds source sub-questions to the total and to the slots", () => {
    expect(totalMarks(spec)).toBe(14);
    expect(slots(spec).map((s) => s.id)).toEqual(["a", "b", "c", "d1", "d2"]);
  });
  it("lists what still needs marks and computes the final score", () => {
    const marking = cleanMarking({ perQuestion: { c: { marks: 5.3 }, d1: { marks: 1 }, a: { marks: 1 } } }, spec);
    expect(marking.perQuestion).toEqual({ c: { marks: 5.5 }, d1: { marks: 1 } });
    expect(unmarked(spec, marking).map((s) => s.id)).toEqual(["d2"]);
    expect(finalScore({ spec, marking, mcq: { score: 3, max: 3 } })).toEqual({ marks: 9.5, max: 14, percent: 68 });
  });
  it("counts words", () => {
    expect(wordCount("  one two\nthree  ")).toBe(3);
    expect(wordCount("")).toBe(0);
  });
});

describe("validation", () => {
  it("accepts a complete test and recomputes a source question's marks from its parts", () => {
    const r = cleanSpec(spec, true);
    expect("spec" in r && r.spec.questions[3].marks).toBe(3);
  });
  it("rejects duplicate ids, wrong option counts and silly numbers", () => {
    const bad = (over: object) => "error" in cleanSpec({ ...spec, ...over }, true);
    expect(bad({ questions: [spec.questions[0], spec.questions[0]] })).toBe(true);
    expect(bad({ questions: [{ ...spec.questions[0], options: ["a", "b"] }] })).toBe(true);
    expect(bad({ minutes: 2 })).toBe(true);
    expect(bad({ due: "soon" })).toBe(true);
    expect(bad({ subject: "maths" })).toBe(true);
    expect(bad({ questions: [{ ...spec.questions[2], marks: 0 }] })).toBe(true);
  });
  it("lets a draft be incomplete", () => {
    expect("spec" in cleanSpec({ ...spec, title: "", questions: [] }, false)).toBe(true);
  });
  it("keeps only real answers", () => {
    expect(cleanAnswers({ a: { choice: 9 }, b: { choice: 2 }, c: { text: "x".repeat(20_000) }, zz: { text: "no" } }, spec)).toMatchObject({ b: { choice: 2 } });
    expect(cleanAnswers({ c: { text: "x".repeat(20_000) } }, spec).c.text).toHaveLength(12_000);
  });
});

describe("question bank", () => {
  const bank: BankQuestion[] = [
    { id: "1", subject: "history", chapterId: "his-bricks", marks: 3, text: "A" },
    { id: "2", subject: "history", chapterId: "his-bricks", marks: 8, text: "B", repeated: true },
    { id: "3", subject: "history", chapterId: "his-bricks", marks: 3, text: "C", repeated: true },
    { id: "4", subject: "history", chapterId: "his-kings", marks: 3, text: "D" },
    { id: "5", subject: "geography", chapterId: "geo-x", marks: 3, text: "E" },
    { id: "6", subject: "history", chapterId: "his-bricks", marks: 3, text: "F" },
    { id: "7", subject: "history", chapterId: "his-bricks", marks: 3, text: "G" },
    { id: "8", subject: "history", chapterId: "his-bricks", marks: 4, text: "H" },
  ];
  it("filters by subject and chapter with repeated questions first", () => {
    expect(filterBank(bank, "history", "his-bricks").map((q) => q.id).slice(0, 2)).toEqual(["3", "2"]);
    expect(filterBank(bank, "history").some((q) => q.id === "4")).toBe(true);
    expect(filterBank(bank, "geography").map((q) => q.id)).toEqual(["5"]);
  });
  it("builds a quick test of up to five questions from one chapter, only from the bank", () => {
    let n = 0;
    const qs = quickQuestions(bank, "history", "his-bricks", () => `q${++n}`);
    expect(qs).toHaveLength(5);
    expect(qs.every((q) => bank.some((b) => b.id === q.bankId && b.text === q.text && b.chapterId === "his-bricks"))).toBe(true);
    expect(qs[0].bankId).toBe("3");
    expect(qs.find((q) => q.bankId === "2")?.type).toBe("long");
    expect(quickQuestions(bank, "economics", "eco-x", () => "x")).toEqual([]);
  });
  it("suggests about two minutes a mark", () => {
    expect(suggestMinutes(spec)).toBe(30);
  });
});
