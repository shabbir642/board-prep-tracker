"use client";

import { useMemo, useState } from "react";
import { Button, Card, inputClass } from "@/components/ui";
import { chapterById, shortTitle } from "@/data/chapters";
import { saveWeeklyReview, weekInput } from "@/lib/actions";
import { addDays, formatShort, weekStart } from "@/lib/dates";
import { useSettings } from "@/lib/settings";
import { shareSunday, type ShareResult } from "@/lib/shareCard";
import { weekSummary } from "@/lib/stats";
import { get, useTable } from "@/lib/store";
import { useToday } from "@/lib/useToday";
import { minutesLabel } from "@/lib/view";

const SHARE_MSG: Record<ShareResult, string> = {
  shared: "Shared.",
  shared_text: "Shared as text.",
  downloaded: "Image saved, and the text is copied. Paste it into your chat.",
  cancelled: "",
};

/** Sunday only: hours this week, chapters behind plan, and her own one-line note. */
export function SundayCard() {
  const s = useSettings();
  const today = useToday();
  const ws = weekStart(today);
  const isSunday = addDays(ws, 6) === today;
  const tasks = useTable("tasks");
  const dayLogs = useTable("dayLogs");
  const chapters = useTable("chapters");
  const reviews = useTable("reviews");
  const [draft, setDraft] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  const w = useMemo(() => {
    void tasks;
    void dayLogs;
    void chapters;
    return weekSummary(weekInput(ws, today));
  }, [tasks, dayLogs, chapters, ws, today]);

  if (!isSunday) return null;
  void reviews;
  const saved = get("reviews", ws)?.sundayNote ?? "";
  const note = draft ?? saved;
  const behind = w.behind.map((id) => shortTitle(chapterById(id)!));

  const saveNote = () => {
    if (draft !== null && draft.trim() !== saved) saveWeeklyReview(ws, { sundayNote: draft.trim() });
    setDraft(null);
  };

  return (
    <Card className="border-primary">
      <h2 className="font-extrabold">Sunday check-in with {s.brotherName}</h2>
      <p className="text-sm text-ink-soft">Three things for your 15 minutes together.</p>
      <dl className="mt-2 space-y-2">
        <div className="rounded-xl bg-surface-2 p-3">
          <dt className="text-xs font-bold uppercase tracking-wide text-ink-soft">Hours studied this week</dt>
          <dd className="text-2xl font-extrabold text-primary">{minutesLabel(w.minutes)}</dd>
        </div>
        <div className="rounded-xl bg-surface-2 p-3">
          <dt className="text-xs font-bold uppercase tracking-wide text-ink-soft">Chapters behind plan</dt>
          <dd className="font-bold">{behind.length ? behind.join(" · ") : "None. You are on track."}</dd>
        </div>
        <div className="rounded-xl bg-surface-2 p-3">
          <dt className="text-xs font-bold uppercase tracking-wide text-ink-soft">
            <label htmlFor="sunday-note">Your note</label>
          </dt>
          <dd>
            <input
              id="sunday-note"
              className={`${inputClass} mt-1`}
              value={note}
              maxLength={160}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={saveNote}
              placeholder="This week I'm proud of… / I'm stuck on…"
            />
            <span className="mt-1 block text-xs text-ink-soft">{s.brotherName} sees this note on his dashboard.</span>
          </dd>
        </div>
      </dl>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button
          disabled={busy}
          onClick={async () => {
            saveNote();
            setBusy(true);
            try {
              const r = await shareSunday({ name: s.name, weekLabel: `${formatShort(w.weekStart)} to ${formatShort(w.weekEnd)}`, hours: minutesLabel(w.minutes), behind, note: (draft ?? saved).trim() });
              setStatus(SHARE_MSG[r]);
            } catch {
              setStatus("Sharing didn't work on this browser. You can read the card out instead.");
            } finally {
              setBusy(false);
            }
          }}
        >
          Share
        </Button>
        {status && (
          <span className="text-sm text-ink-soft" role="status">
            {status}
          </span>
        )}
      </div>
    </Card>
  );
}
