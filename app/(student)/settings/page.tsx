"use client";

import { useRef, useState } from "react";
import { InstallCard } from "@/components/Pwa";
import { FocusSetupGuide } from "@/components/FocusSetupGuide";
import { Button, Card, PageTitle, inputClass } from "@/components/ui";
import { DEFAULT_DATES, OFFICIAL_LINKS, SUBJECTS, type SubjectId } from "@/data/subjects";
import { replan, resetPlan } from "@/lib/actions";
import { addDays, formatDay, isValidDay, istDay, type Day } from "@/lib/dates";
import { downloadText } from "@/lib/download";
import { applyTheme, setSetting, setSettings, useSettings } from "@/lib/settings";
import { exportBackup, importBackup } from "@/lib/store";
import type { Settings } from "@/lib/types";
import { whenReady } from "@/components/ready";
import { Devices } from "@/components/Devices";

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex min-h-14 items-center gap-3">
      <span className="min-w-0 flex-1">
        <span className="block font-bold">{label}</span>
        {hint && <span className="block text-sm text-ink-soft">{hint}</span>}
      </span>
      <input type="checkbox" role="switch" className="size-7 shrink-0 accent-[var(--primary)]" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

/** A text field that saves when she leaves it. */
function SavedText({ label, value, onSave, maxLength = 30 }: { label: string; value: string; onSave: (v: string) => void; maxLength?: number }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-bold">{label}</span>
      <input
        className={inputClass}
        value={draft ?? value}
        maxLength={maxLength}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          if (draft !== null && draft.trim() && draft.trim() !== value) onSave(draft.trim());
          setDraft(null);
        }}
      />
    </label>
  );
}

function ExamDates() {
  const s = useSettings();
  const [dates, setDates] = useState<Record<SubjectId, Day> | null>(null);
  const [deadline, setDeadline] = useState<Day | null>(null);
  const cur = dates ?? s.examDates;
  const dl = deadline ?? s.prepDeadline;
  const first = Object.values(cur).reduce((a, b) => (a < b ? a : b));
  const valid = Object.values(cur).every(isValidDay) && isValidDay(dl);
  const deadlineOk = valid && dl < first;
  const dirty = dates !== null || deadline !== null;

  const save = () => {
    setSettings({ examDates: cur, examDatesConfirmed: true, firstExam: first, prepDeadline: dl });
    setDates(null);
    setDeadline(null);
    replan("rebaseline");
  };

  return (
    <Card>
      <h2 id="dates" className="scroll-mt-4 font-extrabold">
        Exam dates
      </h2>
      <p className="text-sm text-ink-soft">
        Copy these from the official date sheet when it is out.{" "}
        <a className="font-bold text-primary underline" href={OFFICIAL_LINKS.cbse} target="_blank" rel="noopener noreferrer">
          cbse.gov.in
        </a>
        {!s.examDatesConfirmed && " · Right now every subject is on the 25 Feb placeholder."}
      </p>
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        {SUBJECTS.map((sub) => (
          <label key={sub.id} className="block">
            <span className="mb-1 flex items-center gap-2 text-sm font-bold">
              <span className="size-3 rounded-full" style={{ background: sub.color }} /> {sub.name}
            </span>
            <input type="date" className={inputClass} value={cur[sub.id]} min="2027-02-16" max={DEFAULT_DATES.examWindowEnd} onChange={(e) => setDates({ ...cur, [sub.id]: e.target.value })} />
          </label>
        ))}
        <label className="block">
          <span className="mb-1 block text-sm font-bold">Finish all preparation by</span>
          <input type="date" className={inputClass} value={dl} min="2027-01-15" max={addDays(first, -1)} onChange={(e) => setDeadline(e.target.value)} />
        </label>
      </div>
      {valid && !deadlineOk && <p className="mt-2 text-sm text-warn">The preparation deadline needs to be before your first exam ({formatDay(first)}).</p>}
      <p className="mt-2 text-sm text-ink-soft">
        First exam: <span className="font-bold text-ink">{valid ? formatDay(first, true) : "…"}</span>. After the preparation deadline the plan is revision only: no new chapters and no full papers.
      </p>
      <div className="mt-2 flex items-center gap-3">
        <Button onClick={save} disabled={!dirty || !deadlineOk}>
          Save dates and rebuild plan
        </Button>
        {!dirty && s.examDatesConfirmed && <span className="text-sm text-ink-soft">Saved</span>}
      </div>
    </Card>
  );
}

function PlanSettings() {
  const s = useSettings();
  const [hours, setHours] = useState<number | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const h = hours ?? s.hoursPerDay;
  return (
    <Card>
      <h2 id="plan" className="scroll-mt-4 font-extrabold">
        Study plan
      </h2>
      <label className="mt-1 block">
        <span className="flex justify-between text-sm font-bold">
          <span>Study hours a day</span>
          <span>{h} h</span>
        </span>
        <input type="range" min={2} max={10} step={0.5} value={h} onChange={(e) => setHours(Number(e.target.value))} className="h-12 w-full accent-[var(--primary)]" aria-label="Study hours a day" />
      </label>
      <p className="text-sm text-ink-soft">An honest number works better than an ambitious one. Revision week (after the deadline) uses about 70% of this.</p>
      {hours !== null && hours !== s.hoursPerDay && (
        <Button
          className="mt-2"
          onClick={() => {
            setSetting("hoursPerDay", hours);
            setHours(null);
            replan("rebaseline");
          }}
        >
          Save and rebuild plan
        </Button>
      )}

      <div className="mt-3 flex items-center gap-3 border-t border-line pt-3">
        <span className="min-w-0 flex-1">
          <span className="block font-bold">Full timed papers per subject</span>
          <span className="block text-sm text-ink-soft">Six is the goal: the sample paper, two from 2026, two from 2025 and one from 2024.</span>
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="One fewer paper per subject"
            disabled={s.mocksPerSubject <= 2}
            onClick={() => {
              setSetting("mocksPerSubject", s.mocksPerSubject - 1);
              replan("rebaseline");
            }}
            className="grid size-11 place-items-center rounded-xl border border-line text-lg font-bold disabled:opacity-40"
          >
            −
          </button>
          <span className="w-6 text-center text-lg font-extrabold">{s.mocksPerSubject}</span>
          <button
            type="button"
            aria-label="One more paper per subject"
            disabled={s.mocksPerSubject >= 6}
            onClick={() => {
              setSetting("mocksPerSubject", s.mocksPerSubject + 1);
              replan("rebaseline");
            }}
            className="grid size-11 place-items-center rounded-xl border border-line text-lg font-bold disabled:opacity-40"
          >
            +
          </button>
        </div>
      </div>

      <div className="mt-3 border-t border-line pt-3">
        <p className="font-bold">Reset the plan</p>
        <p className="text-sm text-ink-soft">Rebuilds every remaining day from today. What you have already finished, and all your scores and notes, stay as they are.</p>
        {confirmReset ? (
          <div className="mt-2 flex flex-wrap gap-2">
            <Button
              onClick={() => {
                resetPlan();
                setConfirmReset(false);
              }}
            >
              Yes, rebuild from today
            </Button>
            <Button variant="ghost" onClick={() => setConfirmReset(false)}>
              Cancel
            </Button>
          </div>
        ) : (
          <Button variant="soft" className="mt-2" onClick={() => setConfirmReset(true)}>
            Reset plan
          </Button>
        )}
      </div>
    </Card>
  );
}

function Backup() {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const file = useRef<HTMLInputElement>(null);
  return (
    <Card>
      <h2 className="font-extrabold">Backup</h2>
      <p className="text-sm text-ink-soft">Save a copy of everything to a file, or bring a saved copy back. Importing never undoes newer work.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button
          variant="soft"
          onClick={() => {
            downloadText(`board-prep-backup-${istDay()}.json`, JSON.stringify(exportBackup()), "application/json");
            setMsg({ ok: true, text: "Backup saved to your Downloads." });
          }}
        >
          Export backup
        </Button>
        <Button variant="soft" onClick={() => file.current?.click()}>
          Import backup
        </Button>
        <input
          ref={file}
          type="file"
          accept="application/json,.json"
          className="sr-only"
          aria-label="Choose a backup file"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            try {
              if (f.size > 20_000_000) throw new Error("That file is too large to be a backup.");
              const { imported } = importBackup(JSON.parse(await f.text()));
              replan();
              setMsg({ ok: true, text: imported ? `Imported ${imported} records.` : "Nothing newer in that file. You're already up to date." });
            } catch (err) {
              setMsg({ ok: false, text: err instanceof SyntaxError ? "That file isn't a Board Prep backup." : err instanceof Error ? err.message : "Could not read that file." });
            }
          }}
        />
      </div>
      {msg && (
        <p className={`mt-2 text-sm font-bold ${msg.ok ? "text-good" : "text-warn"}`} role="status">
          {msg.text}
        </p>
      )}
    </Card>
  );
}

const THEMES: { id: Settings["theme"]; label: string }[] = [
  { id: "system", label: "Match tablet" },
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
];

function SettingsPage() {
  const s = useSettings();
  const [pomo, setPomo] = useState<{ focus: string; rest: string } | null>(null);
  const savePomo = () => {
    if (!pomo) return;
    const focus = Math.max(5, Math.min(90, Number(pomo.focus) || s.pomodoro.focus));
    const rest = Math.max(1, Math.min(30, Number(pomo.rest) || s.pomodoro.rest));
    setSetting("pomodoro", { focus, rest });
    setPomo(null);
  };

  return (
    <>
      <PageTitle title="Settings" />
      <div className="grid gap-3 wide:grid-cols-2 wide:items-start">
        <div className="min-w-0 space-y-3">
          <ExamDates />
          <PlanSettings />
          <Devices brotherName={s.brotherName} />
          <Backup />
          <InstallCard />
        </div>

        <div className="min-w-0 space-y-3">
          <Card>
            <h2 className="font-extrabold">You</h2>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              <SavedText label="Your name" value={s.name} onSave={(v) => setSetting("name", v)} />
              <SavedText label="What you call your brother" value={s.brotherName} onSave={(v) => setSetting("brotherName", v)} />
            </div>
          </Card>

          <Card>
            <h2 className="font-extrabold">Theme</h2>
            <div className="mt-2 grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Theme">
              {THEMES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="radio"
                  aria-checked={s.theme === t.id}
                  onClick={() => {
                    setSetting("theme", t.id);
                    applyTheme(t.id);
                  }}
                  className={`min-h-12 rounded-xl border text-sm font-bold ${s.theme === t.id ? "border-transparent bg-primary text-primary-ink" : "border-line bg-surface"}`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </Card>

          <Card>
            <h2 className="font-extrabold">Helpers</h2>
            <div className="divide-y divide-line">
              <Toggle label="Nudges" hint={`Gentle reminders on Today, and short messages from ${s.brotherName}.`} checked={s.nudges} onChange={(v) => setSetting("nudges", v)} />
              <Toggle
                label="⚖ CLAT Bridge"
                hint="Small badges showing where board study also helps CLAT. Never adds more than one optional 10-minute item a day."
                checked={s.clat}
                onChange={(v) => {
                  setSetting("clat", v);
                  replan();
                }}
              />
            </div>
          </Card>

          <Card>
            <h2 className="font-extrabold">Focus timer</h2>
            <div className="mt-2 grid grid-cols-2 gap-3">
              <label className="block">
                <span className="mb-1 block text-sm font-bold">Focus (minutes)</span>
                <input
                  className={inputClass}
                  inputMode="numeric"
                  value={pomo?.focus ?? String(s.pomodoro.focus)}
                  onChange={(e) => setPomo({ focus: e.target.value.replace(/\D/g, "").slice(0, 2), rest: pomo?.rest ?? String(s.pomodoro.rest) })}
                  onBlur={savePomo}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-sm font-bold">Break (minutes)</span>
                <input
                  className={inputClass}
                  inputMode="numeric"
                  value={pomo?.rest ?? String(s.pomodoro.rest)}
                  onChange={(e) => setPomo({ focus: pomo?.focus ?? String(s.pomodoro.focus), rest: e.target.value.replace(/\D/g, "").slice(0, 2) })}
                  onBlur={savePomo}
                />
              </label>
            </div>
            <p className="mt-1 text-xs text-ink-soft">25 and 5 suit most people. Focus can be 5 to 90 minutes, breaks 1 to 30.</p>
          </Card>

          <Card>
            <h2 id="focus" className="scroll-mt-4 font-extrabold">
              Fewer distractions on your tablet
            </h2>
            <p className="mb-2 text-sm text-ink-soft">This app can&apos;t switch your tablet&apos;s study mode on for you, so here is how to do it once.</p>
            <FocusSetupGuide compact />
          </Card>

          <Card>
            <h2 className="font-extrabold">About</h2>
            <p className="text-sm text-ink-soft">
              Board Prep Tracker plans and tracks. It doesn&apos;t teach, and it has no ads, no analytics and no AI. Syllabus and papers come from{" "}
              <a className="font-bold text-primary underline" href={OFFICIAL_LINKS.curriculum} target="_blank" rel="noopener noreferrer">
                cbseacademic.nic.in
              </a>{" "}
              and{" "}
              <a className="font-bold text-primary underline" href={OFFICIAL_LINKS.ncertTextbooks} target="_blank" rel="noopener noreferrer">
                ncert.nic.in
              </a>
              .
            </p>
          </Card>
        </div>
      </div>
    </>
  );
}

export default whenReady(SettingsPage);
