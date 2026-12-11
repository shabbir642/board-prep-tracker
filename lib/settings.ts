"use client";

import { useSyncExternalStore } from "react";
import { DEFAULT_DATES, PLACEHOLDER_EXAM_DATE, SUBJECT_IDS, type SubjectId } from "@/data/subjects";
import { all, put, subscribe, type KV } from "./store";
import type { Settings } from "./types";

const each = <T,>(v: T): Record<SubjectId, T> => Object.fromEntries(SUBJECT_IDS.map((s) => [s, v])) as Record<SubjectId, T>;

export const DEFAULT_SETTINGS: Settings = {
  name: "",
  onboarded: false,
  hoursPerDay: 5,
  examDates: each(PLACEHOLDER_EXAM_DATE),
  examDatesConfirmed: false,
  planStart: DEFAULT_DATES.planStart,
  prepDeadline: DEFAULT_DATES.prepDeadline,
  firstExam: DEFAULT_DATES.firstExam,
  mocksPerSubject: 6,
  targets: each(80),
  feltPrepared: each(3),
  theme: "system",
  nudges: true,
  clat: true,
  pomodoro: { focus: 25, rest: 5 },
  lightDays: [],
  restDays: [],
  baseline: {},
  brotherName: "Bhai",
};

let cached: { rows: KV[]; value: Settings } | null = null;

/** Settings are stored one key per record, so two devices editing different settings never clash. */
export function getSettings(): Settings {
  const rows = all("settings");
  if (cached && cached.rows === rows) return cached.value;
  const value = { ...DEFAULT_SETTINGS } as Record<string, unknown>;
  for (const r of rows) {
    if (r.id in DEFAULT_SETTINGS || r.id === "clatDate" || r.id === "baselineAt" || r.id === "inviteCardDismissed" || r.id === "focusSetupDone") {
      value[r.id] = r.value;
    }
  }
  cached = { rows, value: value as unknown as Settings };
  return cached.value;
}

export function setSetting<K extends keyof Settings>(key: K, value: Settings[K]): void {
  put("settings", { id: key, value, updatedAt: 0 });
}

export function setSettings(patch: Partial<Settings>): void {
  for (const [k, v] of Object.entries(patch)) setSetting(k as keyof Settings, v as never);
}

export function useSettings(): Settings {
  return useSyncExternalStore(subscribe, getSettings, () => DEFAULT_SETTINGS);
}

/** Applies the theme choice to the page and remembers it for the next load. */
export function applyTheme(theme: Settings["theme"]): void {
  if (typeof document === "undefined") return;
  const el = document.documentElement;
  if (theme === "system") el.removeAttribute("data-theme");
  else el.setAttribute("data-theme", theme);
  try {
    if (theme === "system") localStorage.removeItem("bpt-theme");
    else localStorage.setItem("bpt-theme", theme);
  } catch {
    /* private mode: the theme still applies for this visit */
  }
}
