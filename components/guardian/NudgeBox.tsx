"use client";

import { useState } from "react";
import { Button, Card, inputClass } from "@/components/ui";
import { CHAPTERS, shortTitle } from "@/data/chapters";
import { SUBJECTS } from "@/data/subjects";
import { sendNudge, suggestFocus, withdrawNudge } from "@/lib/guardianData";
import { NUDGE_MAX, NUDGE_PRESETS, type GuardianView } from "@/lib/guardianView";
import { FOCUS_REASON } from "@/lib/stats";

/** The only things a Guardian can send: a kind message, or a focus chapter she is free to decline. */
export function NudgeBox({ v }: { v: GuardianView }) {
  const [text, setText] = useState("");
  const [sent, setSent] = useState("");
  const [chapter, setChapter] = useState("");
  const send = (m: string) => {
    sendNudge(m);
    setText("");
    setSent("Sent. It shows on her Today screen.");
  };
  const focus = () => {
    const c = CHAPTERS.find((x) => x.id === chapter);
    if (!c) return;
    suggestFocus(c.id, shortTitle(c));
    setChapter("");
    setSent("Suggested. She can accept it or not.");
  };
  const picks = v.week.focus.map((f) => ({ ...f, c: CHAPTERS.find((x) => x.id === f.chapterId) })).filter((f) => f.c);
  const pickIds = new Set(picks.map((p) => p.chapterId));
  return (
    <Card>
      <h2 className="font-extrabold">Send a nudge</h2>
      <p className="text-sm text-ink-soft">A short, kind message. It appears as a card on her Today screen.</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {NUDGE_PRESETS.map((p) => (
          <button key={p} type="button" onClick={() => send(p)} className="min-h-11 rounded-full border border-line bg-surface-2 px-3 text-left text-sm font-bold">
            {p}
          </button>
        ))}
      </div>
      <form
        className="mt-2 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) send(text);
        }}
      >
        <input className={inputClass} value={text} onChange={(e) => setText(e.target.value)} maxLength={NUDGE_MAX} placeholder="Or write your own" aria-label="Your own message" />
        <Button type="submit" disabled={!text.trim()}>
          Send
        </Button>
      </form>

      <h3 className="mt-4 text-sm font-bold">Suggest a focus chapter for next week</h3>
      <p className="text-sm text-ink-soft">You can&apos;t change her plan. If she accepts, the chapter moves to the front of it.</p>
      <div className="mt-1.5 flex gap-2">
        <select className={inputClass} value={chapter} onChange={(e) => setChapter(e.target.value)} aria-label="Chapter to suggest">
          <option value="">Choose a chapter</option>
          {picks.length > 0 && (
            <optgroup label="Suggested by her progress">
              {picks.map((p) => (
                <option key={p.chapterId} value={p.chapterId}>
                  {shortTitle(p.c!)} ({FOCUS_REASON[p.reason]})
                </option>
              ))}
            </optgroup>
          )}
          {SUBJECTS.map((s) => (
            <optgroup key={s.id} label={s.name}>
              {CHAPTERS.filter((c) => c.subject === s.id && c.inSyllabus !== false && c.kind !== "skill" && !pickIds.has(c.id)).map((c) => (
                <option key={c.id} value={c.id}>
                  {shortTitle(c)}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <Button variant="soft" onClick={focus} disabled={!chapter}>
          Suggest
        </Button>
      </div>
      <p className="mt-2 min-h-5 text-sm font-bold text-good" role="status" aria-live="polite">
        {sent}
      </p>

      {v.nudges.length > 0 && (
        <ul className="mt-1 divide-y divide-line">
          {v.nudges.map((n) => (
            <li key={n.id} className="flex min-h-11 items-center gap-2 py-1.5 text-sm">
              <span className="min-w-0 flex-1">
                {n.kind === "focus_suggestion" ? <b>Focus: {n.chapter}</b> : n.message}
                <span className="block text-xs text-ink-soft">
                  {n.seen ? (n.kind === "focus_suggestion" ? (n.accepted ? "Accepted ✓" : "She passed on this one") : "Seen ✓") : "Not seen yet"}
                </span>
              </span>
              {!n.seen && (
                <Button variant="ghost" size="sm" onClick={() => withdrawNudge(n.id)}>
                  Take back
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
