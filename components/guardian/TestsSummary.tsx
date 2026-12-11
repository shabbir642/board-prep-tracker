"use client";

import Link from "next/link";
import { subjectById } from "@/data/subjects";
import { formatShort, istDay } from "@/lib/dates";
import { finalScore } from "@/lib/testModel";
import { useTests } from "@/lib/testsClient";

/** The tests he set, inside the dashboard's Practice card. */
export function TestsSummary() {
  const tests = useTests().filter((t) => !t.isTemplate);
  const toCheck = tests.filter((t) => t.status === "submitted").length;
  const open = tests.filter((t) => t.status === "assigned" || t.status === "in_progress").length;
  const returned = tests
    .filter((t) => t.status === "returned")
    .sort((a, b) => (b.returnedAt ?? 0) - (a.returnedAt ?? 0))
    .slice(0, 4);
  return (
    <>
      <h3 className="mt-3 text-sm font-bold text-ink-soft">Tests you set</h3>
      {tests.length ? (
        <>
          <p className="mt-1 text-sm">
            {toCheck > 0 && (
              <Link href="/guardian/tests" className="mr-2 inline-flex min-h-11 items-center rounded-xl bg-accent-bg px-3 font-bold text-ink">
                {toCheck} to check
              </Link>
            )}
            {open > 0 ? `${open} with her now.` : toCheck === 0 && !returned.length ? "Nothing sent yet." : ""}
          </p>
          <ul className="divide-y divide-line">
            {returned.map((t) => {
              const s = finalScore(t);
              return (
                <li key={t.id} className="flex items-center gap-2 py-2 text-sm">
                  <span className="h-6 w-1.5 shrink-0 rounded-full" style={{ background: subjectById(t.spec.subject).color }} />
                  <span className="min-w-0 flex-1 truncate">{t.spec.title}</span>
                  <span className="text-ink-soft">{t.submittedAt ? formatShort(istDay(t.submittedAt)) : ""}</span>
                  <b>
                    {s.marks}/{s.max} ({s.percent}%)
                  </b>
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <p className="text-sm text-ink-soft">None yet.</p>
      )}
      <Link href="/guardian/tests" className="inline-flex min-h-11 items-center font-bold text-primary underline">
        {tests.length ? "All tests" : "Set a short test"}
      </Link>
    </>
  );
}
