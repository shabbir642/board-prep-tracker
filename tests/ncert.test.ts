import { describe, expect, it } from "vitest";
import { BOOKS, CHAPTERS, NCERT_PDF, chapterById, ncertLink } from "@/data/chapters";
import verified from "./fixtures-ncert.json";

// fixtures-ncert.json is the list of files confirmed on ncert.nic.in (PDF content type, title read
// off the page). These tests stop a chapter from ever pointing at a file outside that list.
const CODE: Record<string, string> = {
  his1: "lehs1", his2: "lehs2", his3: "lehs3", geo1: "legy1", geo2: "legy2",
  pol1: "leps1", pol2: "leps2", eco1: "leec1", eco2: "keec1", flamingo: "lefl1", vistas: "levt1",
};
const files = new Set(verified.map((v) => v.file));

describe("NCERT links", () => {
  it("only links to chapter files that were verified", () => {
    for (const [id, file] of Object.entries(NCERT_PDF)) {
      const c = chapterById(id);
      expect(c, id).toBeDefined();
      expect(files.has(file), `${id} -> ${file}`).toBe(true);
      expect(file.startsWith(CODE[c!.book]), `${id} is in ${c!.book}`).toBe(true);
    }
  });

  it("never gives two chapters the same file", () => {
    const used = Object.values(NCERT_PDF);
    expect(new Set(used).size).toBe(used.length);
  });

  it("gives every in-syllabus book chapter an exact link, and the rest the book page", () => {
    for (const c of CHAPTERS) {
      const link = ncertLink(c);
      if (c.book === "none") continue;
      if (c.inSyllabus) {
        expect(link.exact, c.id).toBe(true);
        expect(link.url).toMatch(/^https:\/\/ncert\.nic\.in\/textbook\/pdf\/[a-z]{4}\d{3}\.pdf$/);
      } else {
        expect(link).toEqual({ url: BOOKS[c.book].page, exact: false });
      }
    }
  });

  it("uses the verified landing page for each book", () => {
    for (const [book, code] of Object.entries(CODE)) {
      const page = verified.find((v) => v.code === code)!.page;
      expect(BOOKS[book as keyof typeof BOOKS].page).toBe(page);
    }
  });
});
