import { describe, expect, it } from "vitest";
import { CHAPTERS } from "@/data/chapters";
import { CLAT_CHAPTER_IDS, CLAT_LINKS } from "@/data/clatLinks";
import { boardsOver, skillMeters } from "@/lib/clatStats";
import { clatAllowed } from "@/lib/planner";
import { realDates } from "./helpers";

describe("CLAT Bridge", () => {
  it("links only to real, in-syllabus chapters, each with a why and a micro-action", () => {
    const ids = new Set(CHAPTERS.filter((c) => c.inSyllabus).map((c) => c.id));
    for (const l of CLAT_LINKS) {
      expect(ids.has(l.chapter), l.chapter).toBe(true);
      expect(l.why.length).toBeGreaterThan(10);
      expect(l.microAction.length).toBeGreaterThan(10);
    }
    expect(new Set(CLAT_CHAPTER_IDS).size).toBe(CLAT_CHAPTER_IDS.length);
  });

  it("is hidden in Phases C and D, when behind, and when switched off", () => {
    expect(clatAllowed("A", false, true)).toBe(true);
    expect(clatAllowed("B", false, true)).toBe(true);
    expect(clatAllowed("C", false, true)).toBe(false);
    expect(clatAllowed("D", false, true)).toBe(false);
    expect(clatAllowed("A", true, true)).toBe(false);
    expect(clatAllowed("A", false, false)).toBe(false);
  });

  it("grows skill meters from paper ratings only", () => {
    expect(skillMeters([]).every((m) => m.level === 0 && m.rated === 0)).toBe(true);
    const m = skillMeters([
      { skills: { assertionReason: 3, passages: 1 } },
      { skills: { assertionReason: 3 } },
      { skills: { assertionReason: 2 }, deleted: true },
      {},
    ]);
    expect(m.find((x) => x.id === "assertionReason")).toMatchObject({ rated: 2, level: 6 / 18 });
    expect(m.find((x) => x.id === "passages")).toMatchObject({ rated: 1, level: 1 / 18 });
    expect(m.find((x) => x.id === "data")).toMatchObject({ rated: 0, level: 0 });
    const full = skillMeters(Array.from({ length: 10 }, () => ({ skills: { data: 3 } })));
    expect(full.find((x) => x.id === "data")!.level).toBe(1);
  });

  it("unlocks the hand-off only after the last board exam", () => {
    expect(boardsOver(realDates, "2027-03-24")).toBe(false);
    expect(boardsOver(realDates, "2027-03-25")).toBe(true);
  });
});
