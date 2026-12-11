"use client";

import { useSyncExternalStore } from "react";
import { DEFAULT_SETTINGS, settingsFromRows } from "./settingsModel";
import { all, put, subscribe, type KV } from "./store";
import type { Settings } from "./types";

export { DEFAULT_SETTINGS };

let cached: { rows: KV[]; value: Settings } | null = null;

export function getSettings(): Settings {
  const rows = all("settings");
  if (cached && cached.rows === rows) return cached.value;
  cached = { rows, value: settingsFromRows(rows) };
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
