// Past papers to track. Each is one official CBSE paper (one set per series).
// Codes are subject/series/set. Papers and marking schemes live on cbse.gov.in and
// cbseacademic.nic.in; the app links there and never hosts the PDFs.

import { SUBJECTS, type SubjectId } from "./subjects";

export interface Paper {
  id: string;
  subject: SubjectId;
  /** 2024 | 2025 | 2026, or 2027 for the 2026-27 Sample Question Paper. */
  year: number;
  code: string;
  label: string;
  sample: boolean;
  note?: string;
}

const SERIES: Record<number, number[]> = {
  2026: [1, 2, 3, 4, 5],
  2025: [1, 2, 4, 5, 6, 7],
  2024: [1, 2, 3, 4, 5],
};

function build(): Paper[] {
  const out: Paper[] = [];
  for (const s of SUBJECTS) {
    out.push({
      id: `sqp-${s.id}`,
      subject: s.id,
      year: 2027,
      code: "SQP 2026-27",
      label: `${s.name} Sample Question Paper 2026-27`,
      sample: true,
      note: "Do first: shows this year's pattern",
    });
    for (const year of [2026, 2025, 2024]) {
      for (const series of SERIES[year]) {
        const code = `${s.paperCode}/${series}/1`;
        out.push({
          id: `${year}-${s.id}-${series}`,
          subject: s.id,
          year,
          code,
          label: `${s.name} ${year} · ${code}`,
          sample: false,
        });
      }
    }
  }
  return out;
}

export const PAPERS: Paper[] = build();

const byId = new Map(PAPERS.map((p) => [p.id, p]));
export function paperById(id: string): Paper | undefined {
  return byId.get(id);
}

export function papersOf(subject: SubjectId): Paper[] {
  return PAPERS.filter((p) => p.subject === subject);
}

/**
 * The six full timed papers the plan schedules per subject, in order:
 * the sample paper, two from 2026, two from 2025 and one from 2024.
 */
export function plannedMockIds(subject: SubjectId): string[] {
  return [
    `sqp-${subject}`,
    `2026-${subject}-1`,
    `2025-${subject}-1`,
    `2026-${subject}-2`,
    `2025-${subject}-2`,
    `2024-${subject}-1`,
  ];
}

export const PAPER_SOURCES = {
  note: "Papers and marking schemes are on cbse.gov.in and cbseacademic.nic.in",
  questionPapers: "https://www.cbse.gov.in/cbsenew/question-paper.html",
  samplePapers: "https://cbseacademic.nic.in/SQP_CLASSXII_2026-27.html",
  markingSchemes: "https://www.cbse.gov.in/cbsenew/marking-scheme.html",
};
