// The Guardian's one-page weekly report. Pure: the Sunday cron job builds it on the server from
// the same records and the same view-model his dashboard uses, and saves the result.

import { CHAPTERS, shortTitle } from "@/data/chapters";
import { paperById } from "@/data/papers";
import { SUBJECTS, subjectById, type SubjectId } from "@/data/subjects";
import { addDays, daysBetween, formatDay, formatShort, type Day } from "./dates";
import { buildGuardianView, STATUS_TEXT, type GuardianData, type Status } from "./guardianView";
import { MOOD_WORD } from "./habits";
import { FOCUS_REASON } from "./stats";
import type { SkipReason } from "./types";

/** A test he set that she handed in during the week. */
export interface ReportTest {
  title: string;
  subject: SubjectId;
  day: Day;
  /** Undefined while it is still waiting for him to check. */
  percent?: number;
  marks?: number;
  max: number;
}

export interface WeeklyReport {
  weekStart: Day;
  weekEnd: Day;
  generatedAt: number;
  /** False when it was built before the week ended. */
  complete: boolean;
  name: string;
  status: Status;
  statusText: string;
  streak: number;
  daysToDeadline: number;
  daysToFirstExam: number;
  minutes: number;
  targetMinutes: number;
  planned: number;
  done: number;
  partial: number;
  skipped: number;
  /** 0–100 */
  completion: number;
  finished: string[];
  slipped: string[];
  subjects: { name: string; coverage: number; minutes: number }[];
  papers: { label: string; subject: string; percent?: number; target: number; belowTarget: boolean }[];
  tests: ReportTest[];
  focus: { chapter: string; subject: string; reason: string }[];
  /** Weekly averages only, and only when the week has enough check-ins. */
  moodAvg?: number;
  sleepAvg?: number;
  clatMinutes: number;
  sundayNote?: string;
  /** One thing for him to say or do. */
  suggestion: string;
}

const chapterName = (id: string) => {
  const c = CHAPTERS.find((x) => x.id === id);
  return c ? shortTitle(c) : id;
};

/** Paper labels often start with the subject's name already; the report shows the subject beside it. */
function paperLabel(paperId: string, subject: SubjectId): string {
  const label = paperById(paperId)?.label ?? paperId;
  const name = subjectById(subject).name;
  return label.startsWith(`${name} `) ? label.slice(name.length + 1) : label;
}

export const hm = (min: number) => {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h ? (m ? `${h} h ${m} m` : `${h} h`) : `${m} min`;
};

const SKIP_WORDS: Record<SkipReason, string> = { tired: "being too tired", hard: "tasks feeling too hard", no_time: "running out of time", no_mood: "not feeling like it" };

/** How many days in a row, ending on `upto`, a subject got no time. Capped at 14. */
export function quietDays(d: Pick<GuardianData, "dayLogs">, subject: SubjectId, upto: Day, since: Day): number {
  const by = new Map(d.dayLogs.filter((l) => !l.deleted).map((l) => [l.date, l]));
  let n = 0;
  for (let day = upto; day >= since && n < 14; day = addDays(day, -1)) {
    if ((by.get(day)?.minutesBySubject?.[subject] ?? 0) > 0) break;
    n++;
  }
  return n;
}

interface SuggestionFacts {
  name: string;
  studied: boolean;
  moodAvg?: number;
  sleepAvg?: number;
  quiet?: { subject: string; days: number; chapter?: string };
  lowPaper?: { subject: string; percent: number; target: number };
  lowTest?: { title: string; percent: number };
  completion: number;
  planned: number;
  topSkip?: SkipReason;
  skipped: number;
  streak: number;
  status: Status;
  finished: string[];
}

/** One suggestion, the most useful first. Always something kind and small. */
export function suggest(f: SuggestionFacts): string {
  const she = f.name || "She";
  if (!f.studied) return `${she} hasn't logged any study this week. Ask how she is doing before you ask about the plan.`;
  if (f.moodAvg !== undefined && f.moodAvg <= 2.5) return `Her mood has been low this week. Leave study talk for a day and do something she enjoys together.`;
  if (f.quiet && f.quiet.days >= 5) return `She has avoided ${f.quiet.subject} for ${f.quiet.days} days. Ask how ${f.quiet.chapter ?? "it"} is going, and offer to sit with her for the first 20 minutes.`;
  if (f.lowPaper) return `Her ${f.lowPaper.subject} paper came in at ${f.lowPaper.percent}% against a target of ${f.lowPaper.target}%. Ask her to show you the two questions that cost the most marks.`;
  if (f.lowTest) return `"${f.lowTest.title}" came in at ${f.lowTest.percent}%. Go through your comments with her once, then set a short retest next week.`;
  if (f.planned >= 5 && f.completion < 50) return `She finished about ${f.completion}% of the plan. Ask which part of the day is hardest, and whether fewer hours a day would feel more doable (she can change this in Settings).`;
  if (f.sleepAvg !== undefined && f.sleepAvg < 6.5) return `She is averaging ${f.sleepAvg} hours of sleep. Suggest a fixed lights-out time, and keep to it with her.`;
  if (f.topSkip && f.skipped >= 3) return `Most of her skips were down to ${SKIP_WORDS[f.topSkip]}. Ask what would make those tasks easier to start.`;
  if (f.streak >= 5) return `Tell her you noticed the ${f.streak}-day streak. Being seen matters more than advice this week.`;
  if (f.finished.length) return `She finished ${f.finished[0]} this week. Ask her to explain one idea from it to you in two minutes.`;
  return `Ask her which chapter felt best this week, and listen before suggesting anything.`;
}

/**
 * The report for the week starting `weekStart` (a Monday). `d.today` is the real day it is built:
 * a week that hasn't ended yet gives a report marked incomplete.
 */
export function buildReport(d: GuardianData, tests: ReportTest[], weekStart: Day, now: number): WeeklyReport {
  const weekEnd = addDays(weekStart, 6);
  const asOf = d.today < weekEnd ? d.today : weekEnd;
  const v = buildGuardianView({ ...d, today: asOf });
  const w = v.week;
  const s = d.settings;
  const habit = d.habits.find((h) => h.weekStart === weekStart);

  const inWeek = tests.filter((t) => t.day >= weekStart && t.day <= weekEnd);
  const papers = w.papers.map((p) => ({ label: paperLabel(p.paperId, p.subject), subject: subjectById(p.subject).name, percent: p.percent, target: s.targets[p.subject], belowTarget: p.belowTarget }));

  // The subject she has left alone the longest, if she still has chapters open in it.
  const quiet = w.quietSubjects
    .map((id) => ({ id, days: quietDays(d, id, asOf, s.planStart) }))
    .sort((a, b) => b.days - a.days)[0];
  const quietChapter = quiet ? (w.focus.find((f) => f.subject === quiet.id)?.chapterId ?? w.behind.find((id) => CHAPTERS.find((c) => c.id === id)?.subject === quiet.id)) : undefined;

  // Plan vs actual. Only a day that is still going (the real today) has its open tasks left out;
  // once the week is over, every planned task counts.
  const logs = d.dayLogs.filter((l) => !l.deleted && l.date >= weekStart && l.date <= asOf && l.date >= s.planStart);
  const open = (l: (typeof logs)[number]) => (l.date === d.today ? Math.max(0, l.planned - l.done - l.partial - l.skipped) : 0);
  const planned = logs.reduce((n, l) => n + l.planned - open(l), 0);
  const fraction = planned ? Math.min(1, (w.done + w.partial * 0.5) / planned) : 0;

  const slipped: string[] = [];
  const left = planned - w.done - w.partial;
  if (planned > 0 && fraction < 0.7 && left > 0) slipped.push(left === 1 ? "1 planned task was left. The plan has moved it forward." : `${left} planned tasks were left. The plan has moved them forward.`);
  if (w.quietSubjects.length) slipped.push(`No time on ${w.quietSubjects.map((id) => subjectById(id).name).join(", ")}.`);
  if (w.behind.length) slipped.push(`Behind the plan: ${w.behind.slice(0, 5).map(chapterName).join(", ")}${w.behind.length > 5 ? ` and ${w.behind.length - 5} more` : ""}.`);
  if (w.topSkipReason && w.skipped >= 3) slipped.push(`Most skips were down to ${SKIP_WORDS[w.topSkipReason]}.`);

  const lowPaper = papers.find((p) => p.belowTarget && p.percent !== undefined);
  const lowTest = inWeek.filter((t) => t.percent !== undefined && t.percent < 50).sort((a, b) => a.percent! - b.percent!)[0];
  const completion = Math.round(fraction * 100);
  const finished = w.finishedChapters.map(chapterName);

  return {
    weekStart,
    weekEnd,
    generatedAt: now,
    complete: d.today >= weekEnd,
    name: s.name,
    status: v.status,
    statusText: STATUS_TEXT[v.status],
    streak: v.streak,
    daysToDeadline: daysBetween(asOf, s.prepDeadline),
    daysToFirstExam: daysBetween(asOf, s.firstExam),
    minutes: w.minutes,
    targetMinutes: w.targetMinutes,
    planned,
    done: w.done,
    partial: w.partial,
    skipped: w.skipped,
    completion,
    finished,
    slipped,
    subjects: SUBJECTS.map((sub) => ({ name: sub.name, coverage: v.subjects.find((x) => x.id === sub.id)?.coverage ?? 0, minutes: w.minutesBySubject[sub.id] ?? 0 })),
    papers,
    tests: inWeek,
    focus: w.focus.map((f) => ({ chapter: chapterName(f.chapterId), subject: subjectById(f.subject).name, reason: FOCUS_REASON[f.reason] })),
    moodAvg: habit?.moodAvg,
    sleepAvg: habit?.sleepAvg,
    clatMinutes: w.clatMinutes,
    sundayNote: v.sunday && v.sunday.weekStart === weekStart && v.sunday.note ? v.sunday.note : undefined,
    suggestion: suggest({
      name: s.name,
      studied: w.minutes > 0 || w.done + w.partial > 0,
      moodAvg: habit?.moodAvg,
      sleepAvg: habit?.sleepAvg,
      quiet: quiet ? { subject: subjectById(quiet.id).name, days: quiet.days, chapter: quietChapter ? chapterName(quietChapter) : undefined } : undefined,
      lowPaper: lowPaper ? { subject: lowPaper.subject, percent: lowPaper.percent!, target: lowPaper.target } : undefined,
      lowTest: lowTest ? { title: lowTest.title, percent: lowTest.percent! } : undefined,
      completion,
      planned,
      topSkip: w.topSkipReason,
      skipped: w.skipped,
      streak: v.streak,
      status: v.status,
      finished,
    }),
  };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** The report as plain lines, for the page, for sharing and for a future email. */
export function reportLines(r: WeeklyReport): { heading: string; lines: string[] }[] {
  const out: { heading: string; lines: string[] }[] = [];
  out.push({
    heading: "This week vs the plan",
    lines: [
      r.planned ? `${r.done} of ${r.planned} planned tasks done${r.partial ? `, ${r.partial} partly` : ""}${r.skipped ? `, ${r.skipped} skipped` : ""} (${r.completion}%).` : "No planned tasks were recorded this week.",
      `${hm(r.minutes)} of study against a target of ${hm(r.targetMinutes)}.`,
      `${r.streak}-day streak. ${r.daysToDeadline} days of preparation left, ${r.daysToFirstExam} to the first exam.`,
    ],
  });
  out.push({ heading: "What she finished", lines: r.finished.length ? [`First read done: ${r.finished.join(", ")}.`] : ["No new chapter finished this week."] });
  if (r.slipped.length) out.push({ heading: "What slipped", lines: r.slipped });
  const scores = [
    ...r.papers.map((p) => (p.percent === undefined ? `${p.subject} · ${p.label}: attempted, not scored yet.` : `${p.subject} · ${p.label}: ${p.percent}% (target ${p.target}%).`)),
    ...r.tests.map((t) => (t.percent === undefined ? `Your test "${t.title}": handed in, waiting for you to check.` : `Your test "${t.title}": ${t.marks}/${t.max} (${t.percent}%).`)),
  ];
  out.push({ heading: "Mock papers and tests", lines: scores.length ? scores : ["None this week."] });
  out.push({ heading: "Coverage", lines: r.subjects.map((s) => `${s.name}: ${s.coverage}% covered${s.minutes ? `, ${hm(s.minutes)} this week` : ""}.`) });
  const habits = [
    r.moodAvg !== undefined ? `Mood, weekly average: ${r.moodAvg} of 5 (${MOOD_WORD[Math.round(r.moodAvg)] ?? ""}).` : "Mood: too few check-ins for an average.",
    r.sleepAvg !== undefined ? `Sleep, weekly average: ${r.sleepAvg} h.` : "Sleep: too few entries for an average.",
  ];
  if (r.clatMinutes) habits.push(`CLAT Bridge: ${hm(r.clatMinutes)}.`);
  out.push({ heading: "Habits", lines: habits });
  out.push({ heading: "Top 3 chapters for next week", lines: r.focus.length ? r.focus.map((f) => `${f.chapter} (${f.subject}): ${f.reason}.`) : ["Nothing stands out. Keep to the plan."] });
  if (r.sundayNote) out.push({ heading: "Her Sunday note", lines: [r.sundayNote] });
  out.push({ heading: "One thing to say or do", lines: [r.suggestion] });
  return out;
}

export const reportTitle = (r: WeeklyReport) => `${r.name ? `${r.name}: ` : ""}week of ${formatShort(r.weekStart)} to ${formatDay(r.weekEnd)}`;

/** A self-contained HTML page of the report, ready for a mailer when email is added. */
export function reportHtml(r: WeeklyReport): string {
  const sections = reportLines(r)
    .map((s) => `<h2 style="font-size:16px;margin:18px 0 6px">${esc(s.heading)}</h2><ul style="margin:0;padding-left:20px">${s.lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>`)
    .join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(reportTitle(r))}</title></head><body style="font-family:system-ui,sans-serif;max-width:640px;margin:0 auto;padding:16px;line-height:1.5;color:#1c2333"><h1 style="font-size:20px;margin:0">${esc(reportTitle(r))}</h1><p style="margin:4px 0 0"><strong>${esc(r.statusText)}</strong>${r.complete ? "" : " · week still in progress"}</p>${sections}</body></html>`;
}
