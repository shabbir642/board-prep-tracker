"use client";

// The question bank a Guardian builds tests from: the past-paper questions in
// data/drillQuestions.json, questions she added herself, and written questions from his earlier
// tests. Nothing is generated.

import { useMemo } from "react";
import { CHAPTERS } from "@/data/chapters";
import seed from "@/data/drillQuestions.json";
import { mergeQuestions, normaliseSeed } from "./drills";
import { useTable } from "./store";
import type { BankQuestion, TestView } from "./testModel";

const SEED = normaliseSeed(seed, CHAPTERS);

export function useBank(tests: TestView[]): BankQuestion[] {
  const custom = useTable("questions");
  return useMemo(() => {
    const out: BankQuestion[] = mergeQuestions(SEED, custom).map((q) => ({ id: q.id, subject: q.subject, chapterId: q.chapterId, marks: q.marks, text: q.text, repeated: q.repeated }));
    const seen = new Set(out.map((q) => q.text.trim().toLowerCase()));
    for (const t of tests) {
      for (const q of t.spec.questions) {
        if ((q.type !== "short" && q.type !== "long") || q.bankId || !q.text.trim()) continue;
        const k = q.text.trim().toLowerCase();
        if (seen.has(k)) continue;
        seen.add(k);
        out.push({ id: `own:${t.id}:${q.id}`, subject: t.spec.subject, chapterId: q.chapterId ?? (t.spec.chapterIds.length === 1 ? t.spec.chapterIds[0] : undefined), marks: q.marks, text: q.text });
      }
    }
    return out;
  }, [custom, tests]);
}
