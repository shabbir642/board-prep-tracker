"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { Card, PageTitle, inputClass } from "@/components/ui";
import { CHAPTERS, shortTitle } from "@/data/chapters";
import { ADMIT_CARD_CHECKS, EVE_COMMON_AFTER, EVE_COMMON_BEFORE, KIT } from "@/data/examAdmin";
import { EXAM_START, SUBJECTS, SUBJECT_IDS, subjectById, type SubjectId } from "@/data/subjects";
import { completeTask, progressOf } from "@/lib/actions";
import { item, setItem } from "@/lib/checklist";
import { addDays, daysBetween, formatDay } from "@/lib/dates";
import { rankAll } from "@/lib/priority";
import { useSettings } from "@/lib/settings";
import { get, useTable } from "@/lib/store";
import type { ChecklistKind } from "@/lib/types";
import { useToday } from "@/lib/useToday";
import { whenReady } from "@/components/ready";

function Tick({ kind, k, label, subject, onChange }: { kind: ChecklistKind; k: string; label: string; subject?: SubjectId; onChange?: (done: boolean) => void }) {
  const it = item(kind, k, subject);
  return (
    <label className="flex min-h-12 items-center gap-3 py-0.5">
      <input
        type="checkbox"
        className="size-6 shrink-0 accent-[var(--primary)]"
        checked={it.done}
        onChange={(e) => {
          setItem(kind, k, { done: e.target.checked, label }, subject);
          onChange?.(e.target.checked);
        }}
      />
      <span className={it.done ? "text-ink-soft line-through" : ""}>{label}</span>
    </label>
  );
}

/** Text or time field stored in a checklist item's note. Saves when she leaves the field. */
function NoteField({ k, label, type = "text", placeholder, inputMode, hint }: { k: string; label: string; type?: string; placeholder?: string; inputMode?: "numeric"; hint?: string }) {
  const saved = item("exam_admin", k).note ?? "";
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-bold">{label}</span>
      <input
        className={inputClass}
        type={type}
        inputMode={inputMode}
        value={draft ?? saved}
        placeholder={placeholder}
        maxLength={200}
        onChange={(e) => {
          const val = inputMode === "numeric" ? e.target.value.replace(/\D/g, "").slice(0, 3) : e.target.value;
          if (type === "time") setItem("exam_admin", k, { note: val, label });
          else setDraft(val);
        }}
        onBlur={() => {
          if (draft !== null && draft !== saved) setItem("exam_admin", k, { note: draft.trim(), label });
          setDraft(null);
        }}
      />
      {hint && <span className="mt-1 block text-xs text-ink-soft">{hint}</span>}
    </label>
  );
}

const toMin = (t: string) => (/^\d{2}:\d{2}$/.test(t) ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) : undefined);
const toTime = (m: number) => {
  const x = ((m % 1440) + 1440) % 1440;
  const h = Math.floor(x / 60);
  return `${h % 12 || 12}:${String(x % 60).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
};

function EveChecklist({ subject }: { subject: SubjectId }) {
  const sub = subjectById(subject);
  const s = useSettings();
  const stored = useTable("chapters");
  const high = useMemo(() => {
    void stored;
    const hidden = new Set(CHAPTERS.filter((c) => progressOf(c.id).hidden).map((c) => c.id));
    const ranks = rankAll(CHAPTERS, hidden);
    return CHAPTERS.filter((c) => c.subject === subject && c.inSyllabus && !hidden.has(c.id) && ranks.get(c.id)?.level === "High").map(shortTitle);
  }, [stored, subject]);
  const lines = [...EVE_COMMON_BEFORE, ...sub.examEveExtras.map((label, i) => ({ key: `extra-${i}`, label })), ...EVE_COMMON_AFTER];
  const doneCount = lines.filter((l) => item("exam_eve", l.key, subject).done).length;

  const afterTick = () => {
    // Ticking the last line also finishes the exam-eve task on Today.
    const all = lines.every((l) => item("exam_eve", l.key, subject).done);
    const task = get("tasks", `eve:${subject}`);
    if (all && task && task.status === "todo") completeTask(task.id);
  };

  return (
    <Card className="border-primary" as="section">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-extrabold">Night before {sub.name}</h2>
          <p className="text-sm text-ink-soft">
            Exam on {formatDay(s.examDates[subject], true)} · {doneCount} of {lines.length} ticked
          </p>
        </div>
        <span className="shrink-0 rounded-full px-2.5 py-1 text-xs font-bold" style={{ background: sub.color, color: "var(--surface)" }}>
          {sub.short}
        </span>
      </div>
      <div className="mt-2 divide-y divide-line">
        {lines.map((l) => (
          <Tick key={l.key} kind="exam_eve" k={l.key} label={l.label} subject={subject} onChange={afterTick} />
        ))}
      </div>
      {high.length > 0 && (
        <p className="mt-2 rounded-xl bg-surface-2 p-2.5 text-sm">
          <span className="font-bold">Your high-priority {sub.name} chapters:</span> {high.join(" · ")}
        </p>
      )}
      <p className="mt-2 text-sm text-ink-soft">You have done the work. Tonight is for packing and sleep.</p>
    </Card>
  );
}

function ExamAdminInner() {
  const params = useSearchParams();
  const router = useRouter();
  const s = useSettings();
  const today = useToday();
  useTable("checklist");

  const eveParam = params.get("eve");
  const eve = SUBJECT_IDS.includes(eveParam as SubjectId) ? (eveParam as SubjectId) : undefined;
  const exams = [...SUBJECTS].sort((a, b) => (s.examDates[a.id] < s.examDates[b.id] ? -1 : 1));

  const admit = item("exam_admin", "admit-card");
  const centre = item("exam_admin", "centre");
  const address = centre.note ?? "";
  const travel = Number(item("exam_admin", "travel").note ?? "") || undefined;
  const report = toMin(item("exam_admin", "report").note ?? "") ?? EXAM_START.hour * 60 + EXAM_START.minute - 30;
  const leaveBy = travel !== undefined ? report - travel - 60 : undefined;
  const firstIn = daysBetween(today, s.firstExam);

  return (
    <>
      <PageTitle title="Exam admin" sub="The non-study jobs. Tick them off early so exam week is only about the papers." />

      <div className="grid gap-3 wide:grid-cols-2 wide:items-start">
        <div className="min-w-0 space-y-3">
          {eve && <EveChecklist key={eve} subject={eve} />}

          <Card>
            <h2 className="font-extrabold">Night before each exam</h2>
            {!s.examDatesConfirmed && <p className="text-sm text-ink-soft">These dates are placeholders until you add your date sheet in Settings.</p>}
            <ul className="mt-1 divide-y divide-line">
              {exams.map((sub) => {
                const lines = EVE_COMMON_BEFORE.length + sub.examEveExtras.length + EVE_COMMON_AFTER.length;
                const done = [...EVE_COMMON_BEFORE, ...sub.examEveExtras.map((_, i) => ({ key: `extra-${i}` })), ...EVE_COMMON_AFTER].filter((l) => item("exam_eve", l.key, sub.id).done).length;
                return (
                  <li key={sub.id}>
                    <button
                      type="button"
                      onClick={() => router.replace(eve === sub.id ? "/exam-admin" : `/exam-admin?eve=${sub.id}`, { scroll: true })}
                      aria-expanded={eve === sub.id}
                      className="flex min-h-14 w-full items-center gap-3 text-left"
                    >
                      <span className="size-3 shrink-0 rounded-full" style={{ background: sub.color }} />
                      <span className="min-w-0 flex-1">
                        <span className="block font-bold">{sub.name}</span>
                        <span className="block text-xs text-ink-soft">
                          Exam {formatDay(s.examDates[sub.id])} · checklist for the evening of {formatDay(addDays(s.examDates[sub.id], -1))}
                        </span>
                      </span>
                      <span className="shrink-0 text-sm font-bold text-ink-soft">
                        {done}/{lines}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </Card>

          <Card>
            <h2 className="font-extrabold">Exam-day timeline</h2>
            <p className="text-sm text-ink-soft">
              CBSE theory papers start at 10:30 am. If your admit card says something different, follow the admit card.
            </p>
            <div className="mt-2 grid grid-cols-2 gap-3">
              <NoteField k="report" label="Reporting time (on admit card)" type="time" />
              <NoteField k="travel" label="Travel time (minutes)" inputMode="numeric" placeholder="e.g. 40" />
              <NoteField k="wake" label="Wake up at" type="time" />
              <NoteField k="leave" label="Leave home at" type="time" />
            </div>
            <p className="mt-2 rounded-xl bg-surface-2 p-2.5 text-sm">
              {leaveBy !== undefined ? (
                <>
                  To reach by <span className="font-bold">{toTime(report)}</span> with an hour in hand, leave by <span className="font-bold">{toTime(leaveBy)}</span>.
                </>
              ) : (
                "Add the travel time and you'll see when to leave, with an hour in hand."
              )}
            </p>
          </Card>
        </div>

        <div className="min-w-0 space-y-3">
          <Card>
            <h2 className="font-extrabold">Admit card</h2>
            <p className="text-sm text-ink-soft">Usually issued through school in early February. Ask your class teacher when to collect it.</p>
            <label className="mt-2 block">
              <span className="mb-1 block text-sm font-bold">Date to collect or check</span>
              <input className={inputClass} type="date" value={admit.date ?? ""} min="2027-01-01" max="2027-03-31" onChange={(e) => setItem("exam_admin", "admit-card", { date: e.target.value || undefined, label: "Admit card" })} />
            </label>
            <Tick kind="exam_admin" k="admit-card" label="I have my admit card" />
            {admit.done && (
              <div className="mt-1 rounded-xl bg-surface-2 px-3 py-1">
                <p className="pt-1 text-sm font-bold">Check these on it:</p>
                {ADMIT_CARD_CHECKS.map((c) => (
                  <Tick key={c.key} kind="exam_admin" k={`admit-${c.key}`} label={c.label} />
                ))}
                <p className="pb-2 text-xs text-ink-soft">Anything wrong? Tell your school straight away so it can be corrected.</p>
              </div>
            )}
          </Card>

          <Card>
            <h2 className="font-extrabold">Exam centre visit</h2>
            <p className="text-sm text-ink-soft">
              Go once before {formatDay(s.firstExam)}
              {firstIn > 0 ? ` (${firstIn} days away)` : ""} so the route is familiar. Plan to leave an hour early on exam days.
            </p>
            <div className="mt-2 space-y-2">
              <NoteField k="centre" label="Centre name and address" placeholder="As printed on the admit card" />
              {address && (
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-12 items-center rounded-xl bg-surface-2 px-4 text-sm font-bold"
                >
                  Open in Maps
                </a>
              )}
              <Tick kind="exam_admin" k="centre-visited" label="I have visited the centre and know the route" />
            </div>
          </Card>

          <Card>
            <h2 className="font-extrabold">Stationery and documents kit</h2>
            <p className="text-sm text-ink-soft">Pack it once, keep it in one pouch, and leave it by the door.</p>
            <div className="mt-1 divide-y divide-line">
              {KIT.map((k) => (
                <Tick key={k.key} kind="exam_admin" k={`kit-${k.key}`} label={k.label} />
              ))}
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}

function ExamAdminPage() {
  return (
    <Suspense fallback={null}>
      <ExamAdminInner />
    </Suspense>
  );
}

export default whenReady(ExamAdminPage);
