"use client";

import { setSetting, useSettings } from "@/lib/settings";

// The app can't change tablet settings itself, so this only guides her through it.
// Menu names differ a little between One UI versions, so the wording stays general.
const STEPS = [
  {
    title: "Open Settings on your tablet",
    body: "Swipe down from the top and tap the gear icon, or find Settings in your apps.",
    art: "gear",
  },
  {
    title: "Find “Modes and Routines”",
    body: "Pick a mode such as Study or Work (the name can vary). If you don't see it, search Settings for “Modes”.",
    art: "modes",
  },
  {
    title: "Choose which apps stay allowed",
    body: "Keep this app, Clock and Calendar. Leave out YouTube, Instagram and games for your study hours.",
    art: "apps",
  },
  {
    title: "Or use Focus mode in Digital Wellbeing",
    body: "Settings → Digital Wellbeing → Focus mode does the same job. On some versions it sits inside Modes and Routines.",
    art: "focus",
  },
  {
    title: "Set your study hours, then switch it on",
    body: "You can start it by hand each time, or let it turn on automatically at the times you study.",
    art: "clock",
  },
] as const;

function Art({ kind }: { kind: string }) {
  const common = { fill: "none", stroke: "var(--primary)", strokeWidth: 2.2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  return (
    <svg width="56" height="56" viewBox="0 0 56 56" aria-hidden="true" className="shrink-0 rounded-2xl bg-surface-2 p-2">
      {kind === "gear" && (
        <g {...common}>
          <circle cx="28" cy="28" r="7" />
          <path d="M28 10v6M28 40v6M10 28h6M40 28h6M15 15l4.5 4.5M36.500 36.500 41 41M41 15l-4.500 4.500M19.500 36.500 15 41" />
        </g>
      )}
      {kind === "modes" && (
        <g {...common}>
          <rect x="10" y="12" width="36" height="12" rx="6" />
          <rect x="10" y="32" width="36" height="12" rx="6" />
          <circle cx="38" cy="18" r="3" fill="var(--accent)" stroke="none" />
          <circle cx="18" cy="38" r="3" fill="var(--line)" stroke="none" />
        </g>
      )}
      {kind === "apps" && (
        <g {...common}>
          <rect x="11" y="11" width="13" height="13" rx="3" />
          <rect x="32" y="11" width="13" height="13" rx="3" />
          <rect x="11" y="32" width="13" height="13" rx="3" />
          <path d="M33 33l11 11M44 33L33 44" stroke="var(--warn)" />
        </g>
      )}
      {kind === "focus" && (
        <g {...common}>
          <circle cx="28" cy="28" r="16" />
          <circle cx="28" cy="28" r="8" />
          <circle cx="28" cy="28" r="2" fill="var(--accent)" stroke="none" />
        </g>
      )}
      {kind === "clock" && (
        <g {...common}>
          <circle cx="28" cy="28" r="16" />
          <path d="M28 18v10l7 5" />
        </g>
      )}
    </svg>
  );
}

export function FocusSetupGuide({ compact = false }: { compact?: boolean }) {
  const s = useSettings();
  return (
    <div>
      {!compact && (
        <p className="mb-3 text-sm text-ink-soft">
          Your tablet can block distracting apps while you study. This app can&apos;t switch that on for you, so here is how to do it once.
        </p>
      )}
      <ol className="space-y-3">
        {STEPS.map((st, i) => (
          <li key={st.title} className="flex items-start gap-3">
            <Art kind={st.art} />
            <div className="min-w-0">
              <p className="font-bold">
                {i + 1}. {st.title}
              </p>
              <p className="text-sm text-ink-soft">{st.body}</p>
            </div>
          </li>
        ))}
      </ol>
      <label className="mt-4 flex min-h-12 items-center gap-3 rounded-xl border border-line bg-surface px-3 font-bold">
        <input
          type="checkbox"
          className="size-6 accent-[var(--primary)]"
          checked={!!s.focusSetupDone}
          onChange={(e) => setSetting("focusSetupDone", e.target.checked)}
        />
        Done — my tablet has a study mode set up
      </label>
    </div>
  );
}
