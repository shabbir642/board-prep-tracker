import { describe, expect, it } from "vitest";
import { CHAPTERS, chaptersOf } from "@/data/chapters";
import { bump, priorityScore, rankAll, rankSubject } from "@/lib/priority";

describe("priority from past-paper weightage", () => {
  const all = rankAll(CHAPTERS);
  const level = (id: string) => all.get(id)!.level;

  it("ranks thirds by appearances within a subject", () => {
    // History has 12 in-syllabus chapters: top 4 by appearances are High.
    expect(level("his-vijayanagara")).toBe("High"); // 71
    expect(level("his-gandhi")).toBe("High"); // 67
    expect(level("his-bricks")).toBe("High"); // 64
    expect(level("his-rebels")).toBe("High"); // 64
  });

  it("bumps a chapter with 3 or more repeats up one level", () => {
    // Kings, Farmers and Towns: 35 appearances is bottom third, but 4 repeats lifts it to Medium.
    expect(level("his-kings-farmers")).toBe("Medium");
    // Peasants: 29 appearances, 2 repeats — stays Low.
    expect(level("his-peasants")).toBe("Low");
    // Era of One-Party Dominance: middle third with 4 repeats becomes High.
    expect(level("pol-one-party")).toBe("High");
    expect(bump("High")).toBe("High");
    expect(bump("Low")).toBe("Medium");
  });

  it("keeps rows that appear in every paper at High", () => {
    expect(level("geo-map")).toBe("High");
    expect(level("eng-reading")).toBe("High");
    expect(level("eng-writing")).toBe("High");
  });

  it("gives under-counted India-book Geography chapters a floor of Medium", () => {
    for (const c of chaptersOf("geography").filter((c) => c.floorMedium)) {
      expect(level(c.id), c.title).not.toBe("Low");
    }
    // World-book chapters can still be Low.
    expect(level("geo-secondary")).toBe("Low");
  });

  it("leaves out-of-syllabus chapters out of the ranking", () => {
    expect(all.get("his-partition")).toEqual({ level: "Low", weight: 0, starred: false });
    expect(all.get("his-mughal-courts")!.weight).toBe(0);
  });

  it("leaves hidden chapters out so they don't push others down", () => {
    const hidden = new Set(["his-vijayanagara"]);
    const r = rankSubject(chaptersOf("history"), hidden);
    expect(r.get("his-vijayanagara")!.weight).toBe(0);
    // 11 chapters left: the top 4 are still High.
    expect(r.get("his-colonialism")!.level).toBe("High");
  });

  it("orders weights by level first, then appearances", () => {
    const w = (id: string) => all.get(id)!.weight;
    expect(w("his-vijayanagara")).toBeGreaterThan(w("his-gandhi"));
    expect(w("his-rebels")).toBeGreaterThan(w("his-kinship"));
    expect(w("his-kinship")).toBeGreaterThan(w("his-peasants"));
  });

  it("scores priority as weight × (6 − confidence)", () => {
    expect(priorityScore(3, 1)).toBe(15);
    expect(priorityScore(3, 5)).toBe(3);
    expect(priorityScore(2, 3)).toBe(6);
    // Out-of-range confidence is clamped.
    expect(priorityScore(2, 9)).toBe(2);
    expect(priorityScore(2, 0)).toBe(10);
  });

  it("marks chapters repeated across years with a star", () => {
    expect(all.get("his-vijayanagara")!.starred).toBe(true);
    expect(all.get("eco-comparative")!.starred).toBe(false);
  });
});
