// CLAT info card. Seed data only: the pattern can change, so the card always points to the
// Consortium's site and never hardcodes an exam date.

export const CLAT_INFO = {
  name: "CLAT (Common Law Admission Test)",
  summary: "120 passage-based multiple-choice questions in 2 hours.",
  sections: [
    { name: "English Language", note: "Comprehension passages: main idea, inference, vocabulary in context" },
    { name: "Current Affairs & GK", note: "Passages built on recent news and the background behind it" },
    { name: "Legal Reasoning", note: "A principle is given; you apply it to facts. No prior legal knowledge needed" },
    { name: "Logical Reasoning", note: "Arguments, assumptions, conclusions" },
    { name: "Quantitative Techniques", note: "Short data sets: percentages, ratios, averages" },
  ],
  marking: "+1 for each correct answer, −0.25 for each wrong answer, 0 for unattempted.",
  checkLatest: {
    label: "Check the latest pattern on consortiumofnlus.ac.in",
    url: "https://consortiumofnlus.ac.in/",
  },
  reminder: "Boards come first. This card is only here so you know what your board study is already building towards.",
} as const;

/** What the "Next up: CLAT" screen suggests once the last board exam is done. */
export const CLAT_NEXT_STEPS = [
  "Take a week off first. You've earned it.",
  "Confirm the exam date and pattern on the Consortium's site, and add the date here.",
  "Keep the daily editorial habit going: it's the one thing that helps every section.",
  "Try one official sample paper untimed, just to see how the passages feel.",
  "Then plan a full routine. That's a new project, and a good one to do with your brother.",
] as const;
