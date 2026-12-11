// Chapter list with past-paper weightage (2024, 2025 and 2026 board papers, all sets).
// "appearances" = distinct question topics from the chapter across the three years.
// "repeats" = topics that came back in more than one year.
// The matching was automatic, so these are relative priority signals, not exact counts.
//
// Syllabus status was checked against the CBSE 2026-27 curriculum: "Kings and Chronicles" and
// "Understanding Partition" are not prescribed; every other chapter here is.

import type { SubjectId } from "./subjects";

export type BookId =
  | "his1" | "his2" | "his3"
  | "geo1" | "geo2"
  | "pol1" | "pol2"
  | "eco1" | "eco2"
  | "flamingo" | "vistas"
  | "none";

export interface Book {
  id: BookId;
  title: string;
  /** Official NCERT page for the whole book. Verified to load. */
  page: string;
}

export const NCERT_HOME = "https://ncert.nic.in/textbook.php";

// Book landing pages. Filled from a link check; anything unverified stays on the NCERT textbook home.
export const BOOKS: Record<BookId, Book> = {
  his1: { id: "his1", title: "Themes in Indian History – Part I", page: NCERT_HOME },
  his2: { id: "his2", title: "Themes in Indian History – Part II", page: NCERT_HOME },
  his3: { id: "his3", title: "Themes in Indian History – Part III", page: NCERT_HOME },
  geo1: { id: "geo1", title: "Fundamentals of Human Geography", page: NCERT_HOME },
  geo2: { id: "geo2", title: "India: People and Economy", page: NCERT_HOME },
  pol1: { id: "pol1", title: "Contemporary World Politics", page: NCERT_HOME },
  pol2: { id: "pol2", title: "Politics in India since Independence", page: NCERT_HOME },
  eco1: { id: "eco1", title: "Introductory Macroeconomics", page: NCERT_HOME },
  eco2: { id: "eco2", title: "Indian Economic Development", page: NCERT_HOME },
  flamingo: { id: "flamingo", title: "Flamingo", page: NCERT_HOME },
  vistas: { id: "vistas", title: "Vistas", page: NCERT_HOME },
  none: { id: "none", title: "", page: NCERT_HOME },
};

export type ChapterKind = "chapter" | "poem" | "skill";

export interface ChapterSeed {
  id: string;
  subject: SubjectId;
  title: string;
  book: BookId;
  kind: ChapterKind;
  /** null = appears in every paper ("always"). */
  appearances: number | null;
  repeats: number;
  /** Appears in every paper: always High priority. */
  always?: boolean;
  /** Under-counted by the matcher: never below Medium. */
  floorMedium?: boolean;
  /** Seed guess; she can hide any chapter, and Settings shows the "verify in syllabus" ones. */
  inSyllabus: boolean;
  verifySyllabus?: boolean;
  /** Rough time for a first read, in minutes. */
  readMinutes: number;
  /** Short label for tight spaces; derived from the title when absent. */
  short?: string;
  /** Exact chapter PDF on ncert.nic.in, stored only where it was confirmed. */
  ncertPdf?: string;
}

type Row = [id: string, title: string, book: BookId, appearances: number | null, repeats: number, extra?: Partial<ChapterSeed>];

function rows(subject: SubjectId, list: Row[]): ChapterSeed[] {
  return list.map(([id, title, book, appearances, repeats, extra]) => ({
    id,
    subject,
    title,
    book,
    kind: "chapter" as ChapterKind,
    appearances,
    repeats,
    inSyllabus: true,
    readMinutes: 50,
    ...extra,
  }));
}

const history = rows("history", [
  ["his-bricks", "Bricks, Beads and Bones (Harappan Civilisation)", "his1", 64, 4],
  ["his-kings-farmers", "Kings, Farmers and Towns", "his1", 35, 4],
  ["his-kinship", "Kinship, Caste and Class", "his1", 40, 3],
  ["his-thinkers", "Thinkers, Beliefs and Buildings", "his1", 53, 4],
  ["his-travellers", "Through the Eyes of Travellers", "his2", 54, 5],
  ["his-bhakti-sufi", "Bhakti-Sufi Traditions", "his2", 53, 3],
  ["his-vijayanagara", "An Imperial Capital: Vijayanagara", "his2", 71, 7],
  ["his-peasants", "Peasants, Zamindars and the State", "his2", 29, 2],
  ["his-mughal-courts", "Kings and Chronicles: Mughal Courts", "his2", 2, 0, { inSyllabus: false }],
  ["his-colonialism", "Colonialism and the Countryside", "his3", 59, 5],
  ["his-rebels", "Rebels and the Raj (Revolt of 1857)", "his3", 64, 4],
  ["his-gandhi", "Mahatma Gandhi and the Nationalist Movement", "his3", 67, 2],
  ["his-partition", "Understanding Partition", "his3", 0, 0, { inSyllabus: false }],
  ["his-constitution", "Framing the Constitution", "his3", 44, 4],
]);

const polsci = rows("polsci", [
  ["pol-bipolarity", "The End of Bipolarity", "pol1", 37, 4],
  ["pol-centres-of-power", "Contemporary Centres of Power", "pol1", 45, 2],
  ["pol-south-asia", "Contemporary South Asia", "pol1", 42, 1],
  ["pol-intl-orgs", "International Organisations", "pol1", 30, 4],
  ["pol-security", "Security in the Contemporary World", "pol1", 32, 2],
  ["pol-environment", "Environment and Natural Resources", "pol1", 27, 2],
  ["pol-globalisation", "Globalisation", "pol1", 10, 0],
  ["pol-nation-building", "Challenges of Nation Building", "pol2", 14, 1],
  ["pol-one-party", "Era of One-Party Dominance", "pol2", 30, 4],
  ["pol-planned-dev", "Politics of Planned Development", "pol2", 11, 1],
  ["pol-external", "India's External Relations", "pol2", 15, 2],
  ["pol-congress-system", "Challenges to and Restoration of the Congress System", "pol2", 9, 1],
  ["pol-crisis", "The Crisis of the Democratic Order", "pol2", 17, 2],
  ["pol-regional", "Regional Aspirations", "pol2", 17, 1],
  ["pol-recent", "Recent Developments in Indian Politics", "pol2", 28, 4],
]);

const geography = rows("geography", [
  ["geo-nature-scope", "Human Geography: Nature and Scope", "geo1", 12, 0, { readMinutes: 35 }],
  ["geo-world-population", "The World Population", "geo1", 37, 4],
  ["geo-human-development", "Human Development", "geo1", 28, 0, { readMinutes: 40 }],
  ["geo-primary", "Primary Activities", "geo1", 48, 5],
  ["geo-secondary", "Secondary Activities", "geo1", 7, 1, { readMinutes: 40 }],
  ["geo-tertiary", "Tertiary and Quaternary Activities", "geo1", 22, 0, { readMinutes: 40 }],
  ["geo-transport-world", "Transport and Communication (World)", "geo1", 9, 1],
  ["geo-trade-world", "International Trade (World)", "geo1", 31, 5],
  ["geo-india-population", "Population: Distribution, Density, Growth (India)", "geo2", 5, 0, { floorMedium: true }],
  ["geo-settlements", "Human Settlements (India)", "geo2", 14, 2, { floorMedium: true, readMinutes: 40 }],
  ["geo-land-agriculture", "Land Resources and Agriculture", "geo2", 13, 0, { floorMedium: true, readMinutes: 60 }],
  ["geo-water", "Water Resources", "geo2", 10, 0, { floorMedium: true, readMinutes: 40 }],
  ["geo-minerals", "Mineral and Energy Resources", "geo2", 17, 1, { floorMedium: true }],
  ["geo-planning", "Planning and Sustainable Development", "geo2", 9, 0, { floorMedium: true, readMinutes: 40 }],
  ["geo-transport-india", "Transport and Communication (India)", "geo2", 13, 0, { floorMedium: true, readMinutes: 40 }],
  ["geo-trade-india", "International Trade (India)", "geo2", 7, 1, { floorMedium: true, readMinutes: 35 }],
  ["geo-issues", "Geographical Perspective on Selected Issues", "geo2", 26, 1, { floorMedium: true, readMinutes: 40 }],
  ["geo-map", "Map work (World + India)", "none", null, 0, { always: true, kind: "skill", readMinutes: 40, short: "Map work" }],
]);

const economics = rows("economics", [
  ["eco-national-income", "National Income and Related Aggregates", "eco1", 61, 4, { readMinutes: 70 }],
  ["eco-money-banking", "Money and Banking", "eco1", 37, 2],
  ["eco-income-employment", "Determination of Income and Employment", "eco1", 36, 0, { readMinutes: 60 }],
  ["eco-budget", "Government Budget and the Economy", "eco1", 23, 0],
  ["eco-bop", "Balance of Payments and Exchange Rate", "eco1", 32, 0],
  ["eco-eve-independence", "Indian Economy on the Eve of Independence", "eco2", 20, 0, { readMinutes: 40 }],
  ["eco-1950-1990", "Indian Economy 1950-1990", "eco2", 24, 1],
  ["eco-lpg", "Liberalisation, Privatisation and Globalisation", "eco2", 24, 0],
  ["eco-human-capital", "Human Capital Formation", "eco2", 35, 1, { readMinutes: 40 }],
  ["eco-rural", "Rural Development", "eco2", 25, 0, { readMinutes: 40 }],
  ["eco-employment", "Employment: Growth, Informalisation", "eco2", 39, 1],
  ["eco-environment", "Environment and Sustainable Development", "eco2", 14, 0, { readMinutes: 40 }],
  ["eco-comparative", "Comparative Development: India, China, Pakistan", "eco2", 53, 0],
]);

const prose = { readMinutes: 40 };
const poem = { kind: "poem" as ChapterKind, readMinutes: 25 };

const english = rows("english", [
  ["eng-reading", "Reading: Unseen passages (comprehension + case-based)", "none", null, 0, { always: true, kind: "skill", readMinutes: 30, short: "Reading: Unseen passages" }],
  ["eng-writing", "Writing: Notice, Invitation, Reply, Job application, Letter to editor, Article, Report", "none", null, 0, { always: true, kind: "skill", readMinutes: 40, short: "Writing formats" }],
  ["eng-last-lesson", "Flamingo: The Last Lesson", "flamingo", 14, 0, prose],
  ["eng-lost-spring", "Flamingo: Lost Spring", "flamingo", 16, 0, prose],
  ["eng-deep-water", "Flamingo: Deep Water", "flamingo", 8, 0, prose],
  ["eng-rattrap", "Flamingo: The Rattrap", "flamingo", 5, 0, prose],
  ["eng-indigo", "Flamingo: Indigo", "flamingo", 4, 0, prose],
  ["eng-poets-pancakes", "Flamingo: Poets and Pancakes", "flamingo", 3, 0, prose],
  ["eng-interview", "Flamingo: The Interview", "flamingo", 17, 1, prose],
  ["eng-going-places", "Flamingo: Going Places", "flamingo", 7, 0, prose],
  ["eng-mother-66", "Poem: My Mother at Sixty-six", "flamingo", 13, 1, poem],
  ["eng-keeping-quiet", "Poem: Keeping Quiet", "flamingo", 8, 0, poem],
  ["eng-thing-of-beauty", "Poem: A Thing of Beauty", "flamingo", 14, 1, poem],
  ["eng-roadside-stand", "Poem: A Roadside Stand", "flamingo", 6, 1, poem],
  ["eng-aunt-jennifer", "Poem: Aunt Jennifer's Tigers", "flamingo", 8, 1, poem],
  ["eng-third-level", "Vistas: The Third Level", "vistas", 17, 0, prose],
  ["eng-tiger-king", "Vistas: The Tiger King", "vistas", 15, 1, prose],
  ["eng-journey", "Vistas: Journey to the End of the Earth", "vistas", 8, 1, prose],
  ["eng-enemy", "Vistas: The Enemy", "vistas", 11, 0, prose],
  ["eng-face-of-it", "Vistas: On the Face of It", "vistas", 17, 0, prose],
  ["eng-memories", "Vistas: Memories of Childhood", "vistas", 15, 0, prose],
]);

export const CHAPTERS: ChapterSeed[] = [...history, ...geography, ...polsci, ...english, ...economics];

const byId = new Map(CHAPTERS.map((c) => [c.id, c]));

export function chapterById(id: string): ChapterSeed | undefined {
  return byId.get(id);
}

export function chaptersOf(subject: SubjectId): ChapterSeed[] {
  return CHAPTERS.filter((c) => c.subject === subject);
}

/** Short display title: drops the "Flamingo:" / "Poem:" prefix and bracketed asides. */
export function shortTitle(c: ChapterSeed): string {
  return c.short ?? c.title.replace(/^(Flamingo|Vistas|Poem):\s*/, "").replace(/\s*\(.*\)$/, "");
}

/** Where "Open NCERT chapter" goes: the confirmed chapter PDF, else the book's official page. */
export function ncertLink(c: ChapterSeed): { url: string; exact: boolean } {
  if (c.ncertPdf) return { url: c.ncertPdf, exact: true };
  return { url: BOOKS[c.book].page, exact: false };
}

// Writing formats (English Core): each needs 3 practice attempts.
export const WRITING_FORMATS = [
  "Notice",
  "Invitation",
  "Reply to invitation",
  "Job application",
  "Letter to the editor",
  "Article",
  "Report",
] as const;

// Economics numericals practice counters.
export const NUMERICAL_TOPICS = ["National Income", "Multiplier", "Money & Banking", "Budget", "BoP"] as const;
