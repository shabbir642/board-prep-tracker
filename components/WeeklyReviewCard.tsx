"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Button, Card, inputClass } from "@/components/ui";
import { chapterById, shortTitle } from "@/data/chapters";
import { subjectById } from "@/data/subjects";
import { saveReviewAnswer, saveWeeklyReview, weekInput } from "@/lib/actions";
import { addDays, formatDay, weekStart } from "@/lib/dates";
import { useSettings } from "@/lib/settings";
import { FOCUS_REASON, weekSummary } from "@/lib/stats";
import { get, useTable } from "@/lib/store";
import { useToday } from "@/lib/useToday";
import { minutesLabel } from "@/lib/view";

/** The Sunday weekly review: what went well, what slipped, next week's focus, one question. */
export function WeeklyReviewCard() {
  const s = useSettings();
  const today = useToday();
  const thisWeek = weekStart(today);
  const isSunday = addDays(thisWeek, 6) === today;
  const [which, setWhich] = useState<"this" | "last">("this");
  const ws = which === "this" ? thisWeek : addDays(thisWeek, -7);
  const hasLast = s.planStart <= addDays(thisWeek, -1);

  const tasks = useTable("tasks");
  const dayLogs = useTable("dayLogs");
  const papers = useTable("papers");
  const chapters = useTable("chapters");
  const reflections = useTable("reflections");
  const reviews = useTable("reviews");

  const w = useMemo(() => {
    void tasks;
    void dayLogs;
    void papers;
    void chapters;
    return weekSummary(weekInput(ws, today));
  }, [tasks, dayLogs, papers, chapters, ws, today]);

  void reflections;
  void reviews;
  const saved = get("reflections", `review:${ws}`);
  const review = get("reviews", ws);
  const [draft, setDraft] = useState<{ ws: string; text: string; shared: boolean } | null>(null);
  const text = draft?.ws === ws ? draft.text : (saved?.text ?? "");
  const shared = draft?.ws === ws ? draft.shared : (saved?.shared ?? false);
  const dirty = draft?.ws === ws && (draft.text !== (saved?.text ?? "") || draft.shared !== (saved?.shared ?? false));

  return (
    <Card className={isSunday && which === "this" ? "border-primary" : ""}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-extrabold">{isSunday && which === "this" ? "Your weekly review" : which === "this" ? "This week so far" : "Last week's review"}</h2>
          <p className="text-sm text-ink-soft">
            {formatDay(w.weekStart)} to {formatDay(w.weekEnd)} · {minutesLabel(w.minutes)} · {w.done} of {w.planned} tasks
          </p>
        </div>
        {hasLast && (
          <div className="flex rounded-xl border border-line p-0.5" role="tablist" aria-label="Week">
            {(["this", "last"] as const).map((k) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={which === k}
                onClick={() => setWhich(k)}
                className={`min-h-11 rounded-lg px-3 text-sm font-bold ${which === k ? "bg-primary text-primary-ink" : "text-ink-soft"}`}
              >
                {k === "this" ? "This week" : "Last week"}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="mt-3 space-y-3">
        <section>
          <h3 className="text-sm font-extrabold text-good">What went well</h3>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm">
            {w.wentWell.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </section>
        <section>
          <h3 className="text-sm font-extrabold text-warn">What slipped</h3>
          {w.slipped.length ? (
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm">
              {w.slipped.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-sm">Nothing worth worrying about.</p>
          )}
        </section>
        <section>
          <h3 className="text-sm font-extrabold">Suggested focus for next week</h3>
          {w.focus.length ? (
            <ul className="mt-1 space-y-1">
              {w.focus.map((f) => {
                const c = chapterById(f.chapterId)!;
                const sub = subjectById(f.subject);
                return (
                  <li key={f.chapterId}>
                    <Link href={`/subjects/${f.subject}`} className="flex min-h-11 items-center gap-2 rounded-xl bg-surface-2 px-3 text-sm" style={{ borderLeft: `4px solid ${sub.color}` }}>
                      <span className="min-w-0 flex-1">
                        <span className="font-bold">{shortTitle(c)}</span>
                        <span className="text-ink-soft"> · {sub.name}</span>
                      </span>
                      <span className="shrink-0 text-xs text-ink-soft">{FOCUS_REASON[f.reason]}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-1 text-sm">Every chapter is marked confident. Keep revising with past papers.</p>
          )}
        </section>
        <section>
          <label className="block">
            <span className="text-sm font-extrabold">One question for you</span>
            <span className="mt-0.5 block text-sm">{w.question}</span>
            <textarea
              className={`${inputClass} mt-2 min-h-20 py-2`}
              value={text}
              onChange={(e) => setDraft({ ws, text: e.target.value, shared })}
              maxLength={400}
              placeholder="A line or two is plenty"
            />
          </label>
          <label className="mt-1 flex min-h-11 items-center gap-3 text-sm">
            <input type="checkbox" className="size-6 accent-[var(--primary)]" checked={shared} onChange={(e) => setDraft({ ws, text, shared: e.target.checked })} />
            Share this answer with {s.brotherName}
          </label>
          <div className="mt-1 flex items-center gap-3">
            <Button
              disabled={!dirty && !!review?.done}
              onClick={() => {
                saveReviewAnswer(ws, text, shared);
                saveWeeklyReview(ws, { done: true });
                setDraft(null);
              }}
            >
              {review?.done && !dirty ? "Saved" : "Save review"}
            </Button>
            {!shared && <span className="text-xs text-ink-soft">Kept private unless you tick the box.</span>}
          </div>
        </section>
      </div>
    </Card>
  );
}
