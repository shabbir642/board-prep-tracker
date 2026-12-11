"use client";

import Link from "next/link";
import { useMemo } from "react";
import { Icon } from "@/components/Icon";
import { PageTitle, ProgressRing } from "@/components/ui";
import { CHAPTERS } from "@/data/chapters";
import { SUBJECTS } from "@/data/subjects";
import { progressOf } from "@/lib/actions";
import { activeChapters, atRisk, coverage } from "@/lib/coverage";
import { daysBetween, formatDay } from "@/lib/dates";
import { useSettings } from "@/lib/settings";
import { useTable } from "@/lib/store";
import { useToday } from "@/lib/useToday";
import { whenReady } from "@/components/ready";

function SubjectsPage() {
  const s = useSettings();
  const today = useToday();
  const stored = useTable("chapters");
  const rows = useMemo(() => {
    void stored;
    const risk = atRisk(CHAPTERS, progressOf, s.examDates, today);
    return SUBJECTS.map((sub) => {
      const list = activeChapters(CHAPTERS, progressOf, sub.id);
      return {
        sub,
        cover: coverage(CHAPTERS, progressOf, sub.id),
        total: list.length,
        started: list.filter((c) => progressOf(c.id).status !== "not_started").length,
        risk: risk.filter((c) => c.subject === sub.id).length,
        examIn: daysBetween(today, s.examDates[sub.id]),
      };
    });
  }, [stored, s.examDates, today]);

  return (
    <>
      <PageTitle title="Subjects" sub="Tap a subject to see its chapters, priorities and practice checklists." />
      <ul className="grid gap-3 sm:grid-cols-2">
        {rows.map(({ sub, cover, total, started, risk, examIn }) => (
          <li key={sub.id}>
            <Link
              href={`/subjects/${sub.id}`}
              className="flex min-h-24 items-center gap-4 rounded-2xl border border-line bg-surface p-4"
              style={{ borderLeft: `6px solid ${sub.color}` }}
            >
              <ProgressRing value={cover} color={sub.color} size={68} label={`${sub.name} coverage`} />
              <span className="min-w-0 flex-1">
                <span className="block text-lg font-extrabold">{sub.name}</span>
                <span className="block text-sm text-ink-soft">
                  {started} of {total} chapters started · exam {formatDay(s.examDates[sub.id])}
                  {examIn >= 0 ? ` (${examIn} days)` : ""}
                </span>
                {risk > 0 && <span className="mt-1 inline-block rounded-full bg-accent-bg px-2 py-0.5 text-xs font-bold">{risk} at risk</span>}
              </span>
              <Icon name="chevron" className="shrink-0 text-ink-soft" />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

export default whenReady(SubjectsPage);
