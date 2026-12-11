// Exam logistics: the non-study jobs that are easy to forget. Wording only; her ticks live in the store.

export const ADMIT_CARD_CHECKS = [
  { key: "name", label: "Name is spelt correctly" },
  { key: "photo", label: "Photo and signature are yours and clear" },
  { key: "roll", label: "Roll number is printed" },
  { key: "subjects", label: "All five subjects and their codes are listed" },
  { key: "centre", label: "Exam centre name and address are printed" },
];

export const KIT = [
  { key: "admit-card", label: "Admit card" },
  { key: "school-id", label: "School ID card" },
  { key: "pens", label: "Blue or black pens (2–3 that you have already written with)" },
  { key: "pencil", label: "Pencil" },
  { key: "eraser", label: "Eraser" },
  { key: "sharpener", label: "Sharpener" },
  { key: "ruler", label: "Ruler" },
  { key: "pouch", label: "Transparent pouch" },
  { key: "water", label: "Water bottle" },
  { key: "watch", label: "A simple watch, if your centre allows one (no smart devices)" },
];

/** The same for every subject; subject-specific lines are added from data/subjects.ts. */
export const EVE_COMMON_BEFORE = [
  { key: "admit", label: "Admit card and school ID are in the pouch" },
  { key: "pens", label: "2–3 pens, pencil, eraser, sharpener and ruler are packed" },
];
export const EVE_COMMON_AFTER = [
  { key: "revise", label: "Revise only your high-priority chapters. Nothing new tonight." },
  { key: "ready", label: "Clothes, bag and water bottle are ready. Alarm is set." },
  { key: "sleep", label: "Lights out by 10:30 pm" },
];
