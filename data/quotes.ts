// Motivation drip: one short line on Today, rotating daily. Plain and kind, never cheesy.

export const QUOTES: string[] = [
  "Start with the smallest task. Starting is the hard part.",
  "You don't have to feel ready. You just have to begin.",
  "One chapter today is worth more than five planned for tomorrow.",
  "A slow day still counts. Show up for 20 minutes.",
  "Nobody remembers everything. Revision is how it sticks.",
  "Done is better than perfect. Tick one thing off.",
  "Missed yesterday? Today is a fresh page.",
  "Write it out once. Your hand remembers what your eyes forget.",
  "Past papers aren't a test of you. They're a map of the exam.",
  "Rest is part of the plan, not a break from it.",
  "The chapter you're avoiding is usually smaller than it feels.",
  "Consistency beats intensity. A little, every day.",
  "You've already done harder things than this chapter.",
  "Close the other tabs. Give this one thing your full attention.",
  "Confused is fine. Confused means you're learning something new.",
  "Read it, close the book, say it back. That's the whole trick.",
  "Ten weeks is plenty when you use them one day at a time.",
  "Small wins add up. Count them.",
  "If it feels too big, cut it in half and do the first half.",
  "Sleep is when your brain files what you studied.",
  "Ask for help early. It saves time later.",
  "A mistake in practice is a mark saved in the exam.",
  "Phone in another room. It makes more difference than you'd think.",
  "You're building a habit, not running a sprint.",
  "Today's effort is tomorrow's confidence.",
  "Finish the page you're on. Then decide about the next one.",
  "Maps, formats, formulas: five minutes a day keeps them fresh.",
  "It's fine to go slowly. It's not fine to stop.",
  "Progress you can't feel is still progress. Check your tracker.",
  "Be as kind to yourself as you'd be to a friend who's studying.",
];

/** The line for a given day. Stable for the whole day, different the next. */
export function quoteFor(dayIndex: number): string {
  const n = QUOTES.length;
  return QUOTES[((dayIndex % n) + n) % n];
}
