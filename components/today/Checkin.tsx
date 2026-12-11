"use client";

import { useState } from "react";
import { Button, Card, inputClass } from "@/components/ui";
import { saveCheckin } from "@/lib/actions";
import { sleepHours } from "@/lib/burnout";
import type { Day } from "@/lib/dates";
import { useSettings } from "@/lib/settings";
import { useTable } from "@/lib/store";

const MOODS = [
  { v: 1, face: "😞", label: "Rough" },
  { v: 2, face: "😕", label: "Low" },
  { v: 3, face: "😐", label: "Okay" },
  { v: 4, face: "🙂", label: "Good" },
  { v: 5, face: "😄", label: "Great" },
];

/** The 2-minute end-of-day check-in. Mood and sleep stay private; only weekly averages are shared. */
export function Checkin({ day }: { day: Day }) {
  const s = useSettings();
  const checkin = useTable("checkins").find((c) => c.id === day);
  const log = useTable("dayLogs").find((l) => l.id === day);
  const hard = useTable("reflections").find((r) => r.id === `hard:${day}`);
  const done = !!checkin;
  const [open, setOpen] = useState(false);
  const [hours, setHours] = useState("");
  const [mood, setMood] = useState<number | undefined>(undefined);
  const [sleepAt, setSleepAt] = useState("");
  const [wakeAt, setWakeAt] = useState("");
  const [text, setText] = useState("");
  const [share, setShare] = useState(false);

  const start = () => {
    setHours(log?.hoursReported !== undefined ? String(log.hoursReported) : "");
    setMood(checkin?.mood);
    setSleepAt(checkin?.sleepAt ?? "");
    setWakeAt(checkin?.wakeAt ?? "");
    setText(hard?.text ?? "");
    setShare(hard?.shared ?? false);
    setOpen(true);
  };

  const save = () => {
    const h = hours.trim() === "" ? undefined : Math.max(0, Math.min(16, Number(hours.replace(",", "."))));
    saveCheckin(day, {
      hours: h !== undefined && Number.isFinite(h) ? h : undefined,
      mood,
      sleepAt: sleepAt || undefined,
      wakeAt: wakeAt || undefined,
      hard: text,
      shareHard: share,
    });
    setOpen(false);
  };

  if (!open) {
    return (
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="font-extrabold">{done ? "Check-in saved" : "End-of-day check-in"}</p>
            <p className="text-sm text-ink-soft">
              {done ? "Thanks for looking back on today. You can edit it until midnight." : "Two minutes: hours, mood, sleep, and one line on what felt hard."}
            </p>
          </div>
          <Button variant={done ? "soft" : "primary"} onClick={start}>
            {done ? "Edit" : "Check in"}
          </Button>
        </div>
      </Card>
    );
  }

  const slept = sleepHours(sleepAt, wakeAt);

  return (
    <Card>
      <p className="text-lg font-extrabold">How did today go?</p>

      <label className="mt-3 block">
        <span className="mb-1 block text-sm font-bold">Hours studied today</span>
        <input
          className={inputClass}
          inputMode="decimal"
          value={hours}
          onChange={(e) => setHours(e.target.value.replace(/[^0-9.,]/g, "").slice(0, 4))}
          placeholder="e.g. 4.5"
          aria-label="Hours studied today"
        />
      </label>

      <fieldset className="mt-3">
        <legend className="mb-1 text-sm font-bold">Mood</legend>
        <div className="grid grid-cols-5 gap-2">
          {MOODS.map((m) => (
            <button
              key={m.v}
              type="button"
              aria-pressed={mood === m.v}
              aria-label={m.label}
              onClick={() => setMood(m.v)}
              className={`flex min-h-14 flex-col items-center justify-center rounded-xl border text-2xl ${
                mood === m.v ? "border-primary bg-accent-bg" : "border-line bg-surface"
              }`}
            >
              <span aria-hidden="true">{m.face}</span>
              <span className="text-[11px] font-bold text-ink-soft">{m.label}</span>
            </button>
          ))}
        </div>
      </fieldset>

      <div className="mt-3 grid grid-cols-2 gap-3">
        <label className="block">
          <span className="mb-1 block text-sm font-bold">Slept at (last night)</span>
          <input type="time" className={inputClass} value={sleepAt} onChange={(e) => setSleepAt(e.target.value)} />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-bold">Woke up at</span>
          <input type="time" className={inputClass} value={wakeAt} onChange={(e) => setWakeAt(e.target.value)} />
        </label>
      </div>
      {slept !== undefined && <p className="mt-1 text-xs text-ink-soft">That&apos;s about {slept} hours of sleep.</p>}

      <label className="mt-3 block">
        <span className="mb-1 block text-sm font-bold">What felt hard today?</span>
        <input className={inputClass} value={text} onChange={(e) => setText(e.target.value)} maxLength={200} placeholder="One line is plenty" />
      </label>
      <label className="mt-2 flex min-h-11 items-center gap-3 text-sm">
        <input type="checkbox" className="size-6 accent-[var(--primary)]" checked={share} onChange={(e) => setShare(e.target.checked)} />
        <span>
          Share this note with {s.brotherName}
          <span className="block text-xs text-ink-soft">Private unless you tick this. Mood and sleep are only ever shared as weekly averages.</span>
        </span>
      </label>

      <div className="mt-3 flex justify-end gap-2">
        <Button variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
        <Button onClick={save}>Save check-in</Button>
      </div>
    </Card>
  );
}
