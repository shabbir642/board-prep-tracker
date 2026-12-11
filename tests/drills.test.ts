import { describe, expect, it } from "vitest";
import { CHAPTERS } from "@/data/chapters";
import { drillAverage, drillMinutes, matchChapter, mergeQuestions, normaliseSeed, pickDrill, rankDrills, rubricScore, wordGuide, type DrillQuestion } from "@/lib/drills";
import type { CustomQuestion } from "@/lib/types";

const q = (id: string, p: Partial<DrillQuestion> = {}): DrillQuestion => ({ id, subject: "polsci", chapterId: "pol-one-party", text: `Question ${id}`, marks: 4, papers: [], repeated: false, ...p });
const pickIn = (questions: DrillQuestion[], p = {}) => ({ questions, subject: "polsci" as const, date: "2026-12-14", attempts: [], level: () => "Medium" as const, starred: () => false, ...p });

describe("drill question bank", () => {
  it("reads the bank file with loosely named fields", () => {
    const raw = [
      { id: "h1", subject: "History", chapter: "Bricks, Beads and Bones", question: "Describe the drainage system of Harappan cities.", estimatedMarks: 3, appearedIn: ["2024 61/1/1", "2026 61/2/1"], repeatedAcrossYears: true },
      { subject: "Political Science", chapter: "Era of One-Party Dominance", text: "Explain any two reasons for the dominance of the Congress party.", marks: 4, papers: "2025 59/1/1" },
      { subject: "Chemistry", question: "Not one of her subjects" },
      { subject: "English Core", chapter: "Poem: Keeping Quiet", question: "What does the poet mean by 'exotic moment'?", marks: "2" },
      "junk",
    ];
    const out = normaliseSeed(raw, CHAPTERS);
    expect(out).toHaveLength(3);
    expect(out[0]).toMatchObject({ id: "h1", subject: "history", chapterId: "his-bricks", marks: 3, repeated: true, papers: ["2024 61/1/1", "2026 61/2/1"] });
    expect(out[1]).toMatchObject({ subject: "polsci", chapterId: "pol-one-party", marks: 4, repeated: false, papers: ["2025 59/1/1"] });
    expect(out[2]).toMatchObject({ subject: "english", chapterId: "eng-keeping-quiet", marks: 2 });
    expect(normaliseSeed({ questions: raw }, CHAPTERS)).toHaveLength(3);
    expect(normaliseSeed(null, CHAPTERS)).toEqual([]);
  });

  it("matches chapter names loosely but never guesses between two chapters", () => {
    expect(matchChapter("An Imperial Capital: Vijayanagara", "history", CHAPTERS)).toBe("his-vijayanagara");
    expect(matchChapter("Rebels and the Raj", "history", CHAPTERS)).toBe("his-rebels");
    expect(matchChapter("Money and Banking", "economics", CHAPTERS)).toBe("eco-money-banking");
    expect(matchChapter("eco-budget", "economics", CHAPTERS)).toBe("eco-budget");
    expect(matchChapter("International Trade", "geography", CHAPTERS)).toBeUndefined(); // World or India? Left untagged.
    expect(matchChapter("International Trade (India)", "geography", CHAPTERS)).toBe("geo-trade-india");
    expect(matchChapter("international trade (world)", "geography", CHAPTERS)).toBe("geo-trade-world");
    expect(matchChapter("", "history", CHAPTERS)).toBeUndefined();
  });

  it("applies her edits and adds her own questions", () => {
    const custom: CustomQuestion[] = [
      { id: "a", updatedAt: 1, override: true, subject: "polsci", chapterId: "pol-recent", marks: 6, text: "" },
      { id: "mine", updatedAt: 1, subject: "history", marks: 8, text: "Explain the features of the Mahanavami Dibba." },
      { id: "gone", updatedAt: 1, subject: "history", marks: 3, text: "Deleted one", deleted: true },
    ];
    const merged = mergeQuestions([q("a"), q("b")], custom);
    expect(merged.map((x) => x.id)).toEqual(["a", "b", "mine"]);
    expect(merged[0]).toMatchObject({ chapterId: "pol-recent", marks: 6, text: "Question a" });
    expect(merged[2]).toMatchObject({ custom: true, subject: "history", marks: 8 });
  });
});

describe("drill timing and self-check", () => {
  it("gives about 2 minutes a mark, within the 15-minute drill", () => {
    expect(drillMinutes(4)).toBe(8);
    expect(drillMinutes(1)).toBe(3);
    expect(drillMinutes(6)).toBe(12);
    expect(drillMinutes(8)).toBe(15);
  });

  it("shows the word limit for the mark value", () => {
    expect(wordGuide(4)).toBe("100–120 words");
    expect(wordGuide(8)).toBe("300–350 words");
  });

  it("scores the rubric out of 100 without counting the marking-scheme tick", () => {
    expect(rubricScore({ keyPoints: 3, withinLimit: true, structure: true, terms: true, checkedScheme: false })).toBe(100);
    expect(rubricScore({ keyPoints: 0, withinLimit: false, structure: false, terms: false, checkedScheme: true })).toBe(0);
    expect(rubricScore({ keyPoints: 2, withinLimit: true, structure: false, terms: true, checkedScheme: true })).toBe(67);
  });

  it("averages the most recent attempts per subject", () => {
    const a = [1, 2, 3, 4, 5, 6].map((d) => ({ subject: "history" as const, score: d * 10, date: `2026-12-1${d}` }));
    expect(drillAverage(a, "history")).toBe(40);
    expect(drillAverage(a, "economics")).toBeUndefined();
  });
});

describe("picking the daily drill", () => {
  it("prefers questions repeated across years, then high-priority chapters", () => {
    const qs = [q("plain"), q("repeat", { repeated: true }), q("high", { chapterId: "pol-recent" })];
    const level = (id: string) => (id === "pol-recent" ? ("High" as const) : ("Low" as const));
    expect(rankDrills(pickIn(qs, { level })).map((x) => x.id)).toEqual(["repeat", "high", "plain"]);
  });

  it("only offers the day's subject, and nothing when the bank has none", () => {
    expect(pickDrill(pickIn([q("h", { subject: "history" })]))).toBeUndefined();
    expect(pickDrill(pickIn([q("h", { subject: "history" }), q("p")]))!.id).toBe("p");
  });

  it("puts questions she has already done behind unseen ones, oldest first", () => {
    const qs = [q("a", { repeated: true }), q("b"), q("c")];
    const attempts = [
      { questionId: "a", date: "2026-12-12", marks: 4, subject: "polsci" as const },
      { questionId: "b", date: "2026-12-10", marks: 4, subject: "polsci" as const },
    ];
    const ranked = rankDrills(pickIn(qs, { attempts })).map((x) => x.id);
    expect(ranked[0]).toBe("c");
    expect(ranked.slice(1)).toEqual(["a", "b"]); // both seen: the repeated one still leads
  });

  it("is stable for a given day and can step to a different question", () => {
    const qs = ["a", "b", "c", "d"].map((id) => q(id));
    expect(pickDrill(pickIn(qs))!.id).toBe(pickDrill(pickIn(qs))!.id);
    const first = pickDrill(pickIn(qs))!.id;
    expect(pickDrill(pickIn(qs, { skip: 1 }))!.id).not.toBe(first);
    expect(pickDrill(pickIn(qs, { skip: 4 }))!.id).toBe(first); // wraps round
  });

  it("leans away from the mark value she drilled last time", () => {
    const qs = [q("four", { marks: 4 }), q("six", { marks: 6 })];
    const attempts = [{ questionId: "old", date: "2026-12-13", marks: 4, subject: "polsci" as const }];
    expect(pickDrill(pickIn(qs, { attempts }))!.id).toBe("six");
  });
});
