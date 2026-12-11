"use client";

import { Button } from "@/components/ui";
import { chapterById, shortTitle } from "@/data/chapters";
import { answerNudge } from "@/lib/actions";
import { useSettings } from "@/lib/settings";
import { useTable } from "@/lib/store";

/** Messages from her Guardian: a kind note to acknowledge, or a focus chapter she can accept or not. */
export function NudgeCards() {
  const s = useSettings();
  const nudges = useTable("nudges");
  if (!s.nudges) return null;
  const open = nudges.filter((n) => n.seenAt === undefined).sort((a, b) => a.createdAt - b.createdAt).slice(0, 3);
  if (!open.length) return null;
  return (
    <div className="space-y-2">
      {open.map((n) => {
        const chapter = n.chapterId ? chapterById(n.chapterId) : undefined;
        return (
          <section key={n.id} className="rounded-2xl border border-line bg-accent-bg p-4" aria-label={`Message from ${s.brotherName}`}>
            <p className="text-xs font-bold text-ink-soft">From {s.brotherName}</p>
            {n.kind === "focus_suggestion" && chapter ? (
              <>
                <p className="text-base font-bold">Could {shortTitle(chapter)} get some extra time next week?</p>
                <p className="text-sm text-ink-soft">It&apos;s only a suggestion. If you say yes, it moves to the front of your plan.</p>
                <div className="mt-2 flex gap-2">
                  <Button onClick={() => answerNudge(n.id, true)}>Yes, add it</Button>
                  <Button variant="soft" onClick={() => answerNudge(n.id, false)}>
                    Not now
                  </Button>
                </div>
              </>
            ) : (
              <>
                <p className="text-base font-bold">{n.message}</p>
                <div className="mt-2">
                  <Button variant="soft" onClick={() => answerNudge(n.id)}>
                    Got it
                  </Button>
                </div>
              </>
            )}
          </section>
        );
      })}
    </div>
  );
}
