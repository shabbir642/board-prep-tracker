// Small display helpers shared by screens.

import { CHAPTERS, chapterById, shortTitle } from "@/data/chapters";
import { paperById } from "@/data/papers";
import { subjectById, type SubjectId } from "@/data/subjects";
import { taskTitle } from "./planner";
import type { PlanTask } from "./types";

export function subjectName(id: SubjectId): string {
  return subjectById(id).name;
}

export function titleOf(t: PlanTask): string {
  if (t.kind === "drill") return "Answer-writing drill";
  if (t.kind === "exam") return `${subjectById(t.subject).name} exam`;
  if (t.kind === "exam_eve") return "Exam-eve checklist";
  if (t.kind === "test") return t.label ?? "Test";
  if (t.kind === "clat") return t.chapterId ? shortTitle(chapterById(t.chapterId)!) : "CLAT Bridge";
  if (t.kind === "mock" || t.kind === "check_paper") {
    const p = t.paperId ? paperById(t.paperId) : undefined;
    return p ? (p.sample ? "Sample Question Paper 2026-27" : `${p.year} paper ${p.code}`) : "Past paper";
  }
  if (t.label && !t.chapterId) return t.label;
  return taskTitle(t, CHAPTERS) || t.label || "";
}

/** "History · Vijayanagara · First read + mark key terms (45 min)" */
export function taskLine(t: PlanTask): string {
  const parts = [subjectById(t.subject).name, titleOf(t), t.action].filter(Boolean);
  return `${parts.join(" · ")}${t.minutes ? ` (${t.minutes} min)` : ""}`;
}

export function minutesLabel(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} m` : `${h} h`;
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}
