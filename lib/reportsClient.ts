"use client";

// The Guardian's saved reports and alerts. Cached on his device so the Reports page opens offline.

import { DEFAULT_ALERT_PREFS, type Alert, type AlertPrefs } from "./alerts";
import type { Day } from "./dates";
import type { WeeklyReport } from "./report";
import { localGet, localSet, useLocal } from "./store";
import { api, getLink } from "./sync";

export interface SavedAlert extends Alert {
  day: Day;
  createdAt: number;
  seen: boolean;
}

export interface ReportsState {
  reports: WeeklyReport[];
  alerts: SavedAlert[];
  prefs: AlertPrefs;
  loadedAt?: number;
}

const CACHE = "guardianReports";
const EMPTY: ReportsState = { reports: [], alerts: [], prefs: DEFAULT_ALERT_PREFS };

export function useReports(): ReportsState {
  return useLocal<ReportsState>(CACHE, EMPTY);
}

const current = () => localGet<ReportsState>(CACHE, EMPTY);

let loading: Promise<void> | null = null;

/** Quietly does nothing when offline or on her device. */
export function refreshReports(): Promise<void> {
  if (getLink()?.role !== "guardian") return Promise.resolve();
  if (loading) return loading;
  loading = api<Omit<ReportsState, "loadedAt">>("/api/guardian/reports")
    .then((r) => localSet(CACHE, { ...r, loadedAt: Date.now() }))
    .catch(() => undefined)
    .finally(() => {
      loading = null;
    });
  return loading;
}

/** Builds the report for a week now (default: the week in progress). */
export async function buildReportNow(weekStart?: Day): Promise<WeeklyReport> {
  const { report } = await api<{ report: WeeklyReport }>("/api/guardian/reports", weekStart ? { weekStart } : {});
  const s = current();
  localSet(CACHE, { ...s, reports: [report, ...s.reports.filter((r) => r.weekStart !== report.weekStart)].sort((a, b) => (a.weekStart < b.weekStart ? 1 : -1)) });
  return report;
}

export function dismissAlert(day: Day): void {
  const s = current();
  localSet(CACHE, { ...s, alerts: s.alerts.map((a) => (a.day === day ? { ...a, seen: true } : a)) });
  void api("/api/guardian/alerts", { seen: day }).catch(() => undefined);
}

export async function saveAlertPrefs(prefs: AlertPrefs): Promise<void> {
  const before = current();
  localSet(CACHE, { ...before, prefs });
  try {
    const r = await api<{ prefs: AlertPrefs }>("/api/guardian/alerts", { prefs });
    localSet(CACHE, { ...current(), prefs: r.prefs });
  } catch (e) {
    localSet(CACHE, { ...current(), prefs: before.prefs });
    throw e;
  }
}
