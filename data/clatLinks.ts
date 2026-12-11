// Board → CLAT links: seed data for the ⚖ badges.
// The Bridge never adds a second syllabus. Each row only points out where board study already
// helps CLAT, with one line on why and one tiny thing to do. It points and tracks; it never teaches.

import type { SubjectId } from "./subjects";

export type ClatSection =
  | "English Language"
  | "Current Affairs & GK"
  | "Legal Reasoning"
  | "Logical Reasoning"
  | "Quantitative Techniques";

export interface ClatLink {
  subject: SubjectId;
  /** Chapter id from data/chapters.ts. */
  chapter: string;
  clatSection: ClatSection[];
  why: string;
  microAction: string;
}

export const CLAT_LINKS: ClatLink[] = [
  // Political Science: strongest overlap (GK, polity concepts, legal reasoning context)
  {
    subject: "polsci",
    chapter: "pol-intl-orgs",
    clatSection: ["Current Affairs & GK"],
    why: "UN organs, the WTO, the IMF and the World Bank come up again and again in GK passages.",
    microAction: "List the six UN organs and one job of each from memory, then check.",
  },
  {
    subject: "polsci",
    chapter: "pol-environment",
    clatSection: ["Current Affairs & GK"],
    why: "Climate summits and environmental treaties are a regular current-affairs theme.",
    microAction: "Note the name and year of two climate agreements from this chapter.",
  },
  {
    subject: "polsci",
    chapter: "pol-security",
    clatSection: ["Current Affairs & GK"],
    why: "News passages on conflicts and alliances assume you know traditional and non-traditional security.",
    microAction: "Write one current example of a non-traditional security threat in a single line.",
  },
  {
    subject: "polsci",
    chapter: "pol-centres-of-power",
    clatSection: ["Current Affairs & GK"],
    why: "The EU, ASEAN and China's rise are staple background for international news passages.",
    microAction: "Jot down the ASEAN member count and one thing the EU does that a country usually does.",
  },
  {
    subject: "polsci",
    chapter: "pol-south-asia",
    clatSection: ["Current Affairs & GK"],
    why: "India's neighbours are in the news constantly, and GK questions build on that.",
    microAction: "Name each neighbour's capital and one recent headline you remember about any one of them.",
  },
  {
    subject: "polsci",
    chapter: "pol-external",
    clatSection: ["Current Affairs & GK"],
    why: "Non-alignment and India's foreign-policy choices are the backdrop to today's diplomacy stories.",
    microAction: "Write two lines on what non-alignment meant, in your own words.",
  },
  {
    subject: "polsci",
    chapter: "pol-crisis",
    clatSection: ["Legal Reasoning"],
    why: "The Emergency is the classic case of fundamental rights against constitutional limits, which legal passages love.",
    microAction: "Note which rights were suspended during the Emergency and which later change tried to prevent a repeat.",
  },
  {
    subject: "polsci",
    chapter: "pol-regional",
    clatSection: ["Legal Reasoning", "Current Affairs & GK"],
    why: "Article 370 and federalism questions show how a rule and its exceptions work.",
    microAction: "Write one sentence on what 'federalism' means, using an example from this chapter.",
  },
  {
    subject: "polsci",
    chapter: "pol-nation-building",
    clatSection: ["Current Affairs & GK"],
    why: "States reorganisation and integration of princely states are standard static GK.",
    microAction: "Note the year of the States Reorganisation Act and the principle it used.",
  },
  {
    subject: "polsci",
    chapter: "pol-one-party",
    clatSection: ["Current Affairs & GK"],
    why: "The Election Commission and the first general elections are common GK facts.",
    microAction: "Write down who conducted the first general election and one challenge they faced.",
  },

  // History
  {
    subject: "history",
    chapter: "his-constitution",
    clatSection: ["Legal Reasoning", "Current Affairs & GK"],
    why: "Legal Reasoning passages often build on constitutional ideas: rights, federalism, minorities.",
    microAction: "While revising, note 3 fundamental rights in your own words.",
  },
  {
    subject: "history",
    chapter: "his-gandhi",
    clatSection: ["Current Affairs & GK"],
    why: "The national movement is core static history for the GK section.",
    microAction: "Put the Non-Cooperation, Civil Disobedience and Quit India movements in order with their years.",
  },
  {
    subject: "history",
    chapter: "his-rebels",
    clatSection: ["Current Affairs & GK"],
    why: "1857 is a favourite static-history topic, including its leaders and centres.",
    microAction: "Match three leaders of 1857 to their centres from memory.",
  },
  {
    subject: "history",
    chapter: "his-colonialism",
    clatSection: ["Current Affairs & GK", "Legal Reasoning"],
    why: "The Permanent Settlement is a clean 'rule and its consequence' story, the shape of a legal reasoning question.",
    microAction: "Write the rule of the Permanent Settlement in one line and one consequence in another.",
  },

  // Economics
  {
    subject: "economics",
    chapter: "eco-national-income",
    clatSection: ["Current Affairs & GK", "Quantitative Techniques"],
    why: "GDP figures are in the news every quarter, and the numericals practise percentages and ratios.",
    microAction: "After your numericals, redo one by estimating the answer in your head first.",
  },
  {
    subject: "economics",
    chapter: "eco-money-banking",
    clatSection: ["Current Affairs & GK"],
    why: "RBI policy and repo-rate changes are regular current-affairs material.",
    microAction: "Write what happens to loans when the repo rate goes up, in one line.",
  },
  {
    subject: "economics",
    chapter: "eco-budget",
    clatSection: ["Current Affairs & GK"],
    why: "The Union Budget is the single biggest economic news event of the year.",
    microAction: "Note the difference between fiscal deficit and revenue deficit in your own words.",
  },
  {
    subject: "economics",
    chapter: "eco-bop",
    clatSection: ["Current Affairs & GK"],
    why: "Stories about the rupee, imports and forex reserves all rest on this chapter.",
    microAction: "Write one line on what a weaker rupee does to imports.",
  },
  {
    subject: "economics",
    chapter: "eco-income-employment",
    clatSection: ["Quantitative Techniques"],
    why: "Multiplier numericals are percentage and ratio practice in disguise.",
    microAction: "Solve one multiplier question, then explain the answer aloud in a sentence.",
  },
  {
    subject: "economics",
    chapter: "eco-comparative",
    clatSection: ["Quantitative Techniques"],
    why: "The comparison tables are data interpretation, the same skill as CLAT's quantitative sets.",
    microAction: "From one table, write two comparisons using 'times' or 'percentage points'.",
  },
  {
    subject: "economics",
    chapter: "eco-lpg",
    clatSection: ["Current Affairs & GK"],
    why: "Reform, privatisation and trade policy are recurring news themes.",
    microAction: "Note one recent headline that is really about liberalisation or privatisation.",
  },
  {
    subject: "economics",
    chapter: "eco-employment",
    clatSection: ["Current Affairs & GK"],
    why: "Jobs data and informal work come up often in editorials.",
    microAction: "Write what 'informalisation' means in one line.",
  },
  {
    subject: "economics",
    chapter: "eco-rural",
    clatSection: ["Current Affairs & GK"],
    why: "Rural credit and farm schemes are frequent in government-policy news.",
    microAction: "Note one institution that gives rural credit and what it does.",
  },
  {
    subject: "economics",
    chapter: "eco-environment",
    clatSection: ["Current Affairs & GK"],
    why: "Sustainable development is a common editorial and GK theme.",
    microAction: "Write a one-line definition of sustainable development from memory.",
  },

  // Geography
  {
    subject: "geography",
    chapter: "geo-trade-world",
    clatSection: ["Current Affairs & GK"],
    why: "The WTO, trade blocs and major ports appear in trade news and GK.",
    microAction: "Name two trade blocs and one member of each.",
  },
  {
    subject: "geography",
    chapter: "geo-trade-india",
    clatSection: ["Current Affairs & GK"],
    why: "India's ports and export mix are standard GK.",
    microAction: "Mark three major Indian ports on a rough outline map.",
  },
  {
    subject: "geography",
    chapter: "geo-human-development",
    clatSection: ["Current Affairs & GK", "Quantitative Techniques"],
    why: "HDI rankings are news every year, and reading the tables is data interpretation.",
    microAction: "Note the three dimensions the HDI measures.",
  },
  {
    subject: "geography",
    chapter: "geo-world-population",
    clatSection: ["Current Affairs & GK", "Quantitative Techniques"],
    why: "Population figures and growth rates are classic data-interpretation material.",
    microAction: "From one table, work out one growth rate or density by hand.",
  },
  {
    subject: "geography",
    chapter: "geo-india-population",
    clatSection: ["Current Affairs & GK", "Quantitative Techniques"],
    why: "Census numbers come up in GK, and density questions are ratio practice.",
    microAction: "Compare two states' densities and write which is higher and roughly by how much.",
  },
  {
    subject: "geography",
    chapter: "geo-minerals",
    clatSection: ["Current Affairs & GK"],
    why: "Energy sources and mineral policy are regular current-affairs topics.",
    microAction: "List two conventional and two non-conventional energy sources.",
  },
  {
    subject: "geography",
    chapter: "geo-water",
    clatSection: ["Current Affairs & GK"],
    why: "Water schemes and river disputes are frequent news items.",
    microAction: "Note one water-conservation scheme mentioned in this chapter.",
  },
  {
    subject: "geography",
    chapter: "geo-map",
    clatSection: ["Current Affairs & GK"],
    why: "Places in the news are easier to remember once you can find them on a map.",
    microAction: "Find one place from this week's news on your map.",
  },

  // English Core
  {
    subject: "english",
    chapter: "eng-reading",
    clatSection: ["English Language"],
    why: "CLAT's English section is entirely passage-based, exactly like this practice.",
    microAction: "After the passage, write its main idea in one sentence.",
  },
  {
    subject: "english",
    chapter: "eng-writing",
    clatSection: ["Logical Reasoning"],
    why: "An article or letter to the editor is an argument: a claim, reasons and a conclusion.",
    microAction: "Underline your claim and your strongest reason in what you wrote.",
  },
  {
    subject: "english",
    chapter: "eng-lost-spring",
    clatSection: ["English Language"],
    why: "Literature extracts train tone and inference, the heart of CLAT comprehension.",
    microAction: "Pick one sentence and write what the author implies but does not say.",
  },
  {
    subject: "english",
    chapter: "eng-interview",
    clatSection: ["English Language"],
    why: "Opinion pieces like this one test tone and the author's attitude.",
    microAction: "Write the author's view of interviews in one line.",
  },
];

const byChapter = new Map(CLAT_LINKS.map((l) => [l.chapter, l]));

export function clatLinkFor(chapterId: string | undefined): ClatLink | undefined {
  return chapterId ? byChapter.get(chapterId) : undefined;
}

export const CLAT_CHAPTER_IDS: string[] = CLAT_LINKS.map((l) => l.chapter);

/** Source-based questions in any History chapter train close reading. */
export const SOURCE_BASED_NOTE = {
  clatSection: "English Language" as ClatSection,
  why: "Source-based questions are close reading: finding what a passage says and what it implies.",
  microAction: "After one source question, note one inference you had to make.",
};

/** Question formats inside board papers that feed the four CLAT skill meters. */
export const CLAT_SKILLS = [
  { id: "assertionReason", label: "Assertion–Reason and statement MCQs", section: "Logical Reasoning" as ClatSection },
  { id: "defendRefute", label: "“Defend or refute / Do you agree?”", section: "Logical Reasoning" as ClatSection },
  { id: "passages", label: "Unseen passages", section: "English Language" as ClatSection },
  { id: "data", label: "Data tables and numericals", section: "Quantitative Techniques" as ClatSection },
] as const;

export type ClatSkillId = (typeof CLAT_SKILLS)[number]["id"];
