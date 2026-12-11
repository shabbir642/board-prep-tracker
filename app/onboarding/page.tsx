"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { FocusSetupGuide } from "@/components/FocusSetupGuide";
import { Button, Card, inputClass } from "@/components/ui";
import { PLACEHOLDER_EXAM_DATE, SUBJECTS, type SubjectId } from "@/data/subjects";
import { finishOnboarding } from "@/lib/actions";
import { formatDay, isValidDay } from "@/lib/dates";
import { DEFAULT_SETTINGS, setSettings, useSettings } from "@/lib/settings";
import { initStore, useReady } from "@/lib/store";

const STEPS = ["Name", "Exam dates", "Hours", "How prepared", "Focus"] as const;
const FEEL = ["Not at all", "A little", "Halfway", "Mostly", "Very"];

export default function OnboardingPage() {
  const ready = useReady();
  const saved = useSettings();
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [dates, setDates] = useState<Record<SubjectId, string>>(DEFAULT_SETTINGS.examDates);
  const [hours, setHours] = useState(5);
  const [felt, setFelt] = useState<Record<SubjectId, number>>(DEFAULT_SETTINGS.feltPrepared);
  const [building, setBuilding] = useState(false);

  useEffect(() => {
    void initStore();
  }, []);
  useEffect(() => {
    if (ready && saved.onboarded && !building) router.replace("/");
  }, [ready, saved.onboarded, building, router]);

  if (!ready) {
    return (
      <div className="grid min-h-dvh place-items-center text-sm font-bold text-ink-soft" role="status">
        Getting things ready…
      </div>
    );
  }

  const datesOk = SUBJECTS.every((s) => isValidDay(dates[s.id]));
  const canNext = step === 0 ? name.trim().length > 0 : step === 1 ? datesOk : true;

  const finish = () => {
    setBuilding(true);
    const sorted = Object.values(dates).sort();
    const confirmed = SUBJECTS.some((s) => dates[s.id] !== PLACEHOLDER_EXAM_DATE);
    setSettings({
      name: name.trim(),
      examDates: dates,
      examDatesConfirmed: confirmed,
      firstExam: sorted[0],
      hoursPerDay: hours,
      feltPrepared: felt,
    });
    finishOnboarding();
    router.replace("/");
  };

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col px-4 py-6">
      <header className="mb-4">
        <p className="text-sm font-bold text-primary">Board Prep</p>
        <h1 className="text-2xl font-extrabold">
          {step === 0 ? "Hello! Let's set up your desk." : STEPS[step] === "Focus" ? "One last thing: fewer distractions" : `Step ${step + 1} of ${STEPS.length}`}
        </h1>
        <div className="mt-3 flex gap-1.5" aria-hidden="true">
          {STEPS.map((s, i) => (
            <span key={s} className={`h-1.5 flex-1 rounded-full ${i <= step ? "bg-primary" : "bg-line"}`} />
          ))}
        </div>
      </header>

      <Card className="flex-1">
        {step === 0 && (
          <label className="block">
            <span className="mb-2 block text-lg font-bold">What should I call you?</span>
            <input
              className={inputClass}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your name"
              autoComplete="given-name"
              autoFocus
              maxLength={40}
              onKeyDown={(e) => {
                if (e.key === "Enter" && name.trim()) setStep(1);
              }}
            />
            <span className="mt-2 block text-sm text-ink-soft">Just for greetings. This takes about a minute in all.</span>
          </label>
        )}

        {step === 1 && (
          <div>
            <p className="text-lg font-bold">When are your exams?</p>
            <p className="mb-3 text-sm text-ink-soft">
              Don&apos;t have the date sheet handy? Leave them as they are. You can change them any time in Settings.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              {SUBJECTS.map((s) => (
                <label key={s.id} className="block">
                  <span className="mb-1 flex items-center gap-2 text-sm font-bold">
                    <span className="size-3 rounded-full" style={{ background: s.color }} />
                    {s.name}
                  </span>
                  <input
                    type="date"
                    className={inputClass}
                    value={dates[s.id]}
                    min="2027-02-16"
                    max="2027-04-09"
                    onChange={(e) => setDates({ ...dates, [s.id]: e.target.value })}
                  />
                </label>
              ))}
            </div>
          </div>
        )}

        {step === 2 && (
          <div>
            <p className="text-lg font-bold">On a normal day, how many hours can you study?</p>
            <p className="mb-4 text-sm text-ink-soft">Be honest, not ambitious. A plan you can keep beats a plan that looks good.</p>
            <p className="text-center text-5xl font-extrabold text-primary" aria-live="polite">
              {hours}
              <span className="text-xl"> hours</span>
            </p>
            <input
              type="range"
              min={2}
              max={10}
              step={0.5}
              value={hours}
              onChange={(e) => setHours(Number(e.target.value))}
              className="mt-4 h-12 w-full accent-[var(--primary)]"
              aria-label="Study hours on a normal day"
            />
            <div className="flex justify-between text-xs font-bold text-ink-soft">
              <span>2</span>
              <span>6</span>
              <span>10</span>
            </div>
          </div>
        )}

        {step === 3 && (
          <div>
            <p className="text-lg font-bold">How prepared do you feel in each subject?</p>
            <p className="mb-3 text-sm text-ink-soft">1 is “not at all”, 5 is “very”. There are no wrong answers; it only decides what comes first.</p>
            <div className="space-y-4">
              {SUBJECTS.map((s) => (
                <fieldset key={s.id}>
                  <legend className="mb-1.5 flex items-center gap-2 text-sm font-bold">
                    <span className="size-3 rounded-full" style={{ background: s.color }} />
                    {s.name}
                    <span className="font-normal text-ink-soft">· {FEEL[felt[s.id] - 1]}</span>
                  </legend>
                  <div className="grid grid-cols-5 gap-2">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        aria-pressed={felt[s.id] === n}
                        onClick={() => setFelt({ ...felt, [s.id]: n })}
                        className={`min-h-12 rounded-xl border text-base font-extrabold ${
                          felt[s.id] === n ? "border-transparent text-white" : "border-line bg-surface text-ink"
                        }`}
                        style={felt[s.id] === n ? { background: s.color, color: "var(--surface)" } : undefined}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </fieldset>
              ))}
            </div>
          </div>
        )}

        {step === 4 && (
          <div>
            <FocusSetupGuide />
            <p className="mt-3 text-sm text-ink-soft">No time now? Skip it. The same guide is in Settings.</p>
          </div>
        )}
      </Card>

      <footer className="mt-4 flex items-center justify-between gap-3">
        <Button variant="ghost" onClick={() => setStep(Math.max(0, step - 1))} disabled={step === 0 || building}>
          Back
        </Button>
        {step < STEPS.length - 1 ? (
          <Button size="lg" onClick={() => setStep(step + 1)} disabled={!canNext}>
            Next
          </Button>
        ) : (
          <Button size="lg" onClick={finish} disabled={building}>
            {building ? "Building your plan…" : "Build my plan"}
          </Button>
        )}
      </footer>
      {step === 1 && datesOk && (
        <p className="mt-2 text-center text-xs text-ink-soft">First paper: {formatDay(Object.values(dates).sort()[0], true)}</p>
      )}
    </main>
  );
}
