// Exam pattern seed data, in one editable file.
// Checked against the CBSE 2026-27 curriculum and Sample Question Papers (cbseacademic.nic.in),
// which state there is no change in question paper design for 2026-27.

export type SubjectId = "history" | "geography" | "polsci" | "english" | "economics";

export interface Subject {
  id: SubjectId;
  name: string;
  short: string;
  /** CBSE paper code prefix, e.g. 61 in "61/1/1". */
  paperCode: string;
  cbseCode: string;
  maxMarks: number;
  durationMin: number;
  pattern: string;
  hasMap: boolean;
  /** CSS variable names for this subject's colour, used everywhere. */
  color: string;
  colorBg: string;
  colorName: string;
  examEveExtras: string[];
}

export const SUBJECTS: Subject[] = [
  {
    id: "history",
    name: "History",
    short: "Hist",
    paperCode: "61",
    cbseCode: "027",
    maxMarks: 80,
    durationMin: 180,
    pattern: "34 questions: A 21×1 MCQ · B 6×3 short · C 3×8 long · D 3×4 source-based · E 1×5 map.",
    hasMap: true,
    color: "var(--history)",
    colorBg: "var(--history-bg)",
    colorName: "terracotta",
    examEveExtras: ["Map sheet practice: one quick look at your marked maps", "Pencil and eraser for the map question"],
  },
  {
    id: "geography",
    name: "Geography",
    short: "Geo",
    paperCode: "64",
    cbseCode: "029",
    maxMarks: 70,
    durationMin: 180,
    pattern: "30 questions: A 17×1 MCQ · B 2×3 source-based · C 4×3 short · D 5×5 long · E 2×5 map (World + India).",
    hasMap: true,
    color: "var(--geography)",
    colorBg: "var(--geography-bg)",
    colorName: "green",
    examEveExtras: ["India and World map lists: one quick look", "Pencil and eraser for the map question"],
  },
  {
    id: "polsci",
    name: "Political Science",
    short: "Pol Sci",
    paperCode: "59",
    cbseCode: "028",
    maxMarks: 80,
    durationMin: 180,
    pattern: "30 questions: A 12×1 MCQ · B 6×2 · C 5×4 · D 3×4 cartoon/passage/map · E 4×6.",
    hasMap: true,
    color: "var(--polsci)",
    colorBg: "var(--polsci-bg)",
    colorName: "indigo",
    examEveExtras: ["Skim key terms and years for the ★ chapters"],
  },
  {
    id: "english",
    name: "English Core",
    short: "Eng",
    paperCode: "1",
    cbseCode: "301",
    maxMarks: 80,
    durationMin: 180,
    pattern: "Reading 22 (two unseen passages) · Writing 18 (notice, invitation/reply, letter, article/report) · Literature 40 (Flamingo + Vistas).",
    hasMap: false,
    color: "var(--english)",
    colorBg: "var(--english-bg)",
    colorName: "plum",
    examEveExtras: ["Look over the writing formats once: notice, invitation, letters, article, report"],
  },
  {
    id: "economics",
    name: "Economics",
    short: "Eco",
    paperCode: "58",
    cbseCode: "030",
    maxMarks: 80,
    durationMin: 180,
    pattern: "Sec A Macroeconomics 40 · Sec B Indian Economic Development 40: 20×1 MCQ · 4×3 · 6×4 · 4×6.",
    hasMap: false,
    color: "var(--economics)",
    colorBg: "var(--economics-bg)",
    colorName: "teal",
    examEveExtras: ["Formula sheet: national income, multiplier, budget deficits — one read"],
  },
];

export const SUBJECT_IDS: SubjectId[] = SUBJECTS.map((s) => s.id);

export function subjectById(id: string): Subject {
  const s = SUBJECTS.find((x) => x.id === id);
  if (!s) throw new Error(`Unknown subject: ${id}`);
  return s;
}

/** Key dates. Stored in settings too, so she can edit them. */
export const DEFAULT_DATES = {
  planStart: "2026-12-11",
  prepDeadline: "2027-02-20",
  firstExam: "2027-02-25",
  examWindowEnd: "2027-04-09",
} as const;

/** Placeholder until the official date sheet is entered in Settings. */
export const PLACEHOLDER_EXAM_DATE = "2027-02-25";

/** CBSE theory papers start at 10:30 am; the admit card wins if it says otherwise. */
export const EXAM_START = { hour: 10, minute: 30 } as const;

export const OFFICIAL_LINKS = {
  ncertTextbooks: "https://ncert.nic.in/textbook.php",
  cbse: "https://www.cbse.gov.in/",
  cbseAcademic: "https://cbseacademic.nic.in/",
  curriculum: "https://cbseacademic.nic.in/curriculum_2027.html",
  samplePapers: "https://cbseacademic.nic.in/SQP_CLASSXII_2026-27.html",
  questionPapers: "https://www.cbse.gov.in/cbsenew/question-paper.html",
  markingSchemes: "https://www.cbse.gov.in/cbsenew/marking-scheme.html",
  clat: "https://consortiumofnlus.ac.in/",
} as const;
