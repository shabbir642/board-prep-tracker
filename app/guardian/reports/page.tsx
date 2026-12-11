"use client";

import { useEffect, useState } from "react";
import { whenReady } from "@/components/ready";
import { StatusChip } from "@/components/guardian/Sections";
import { Button, Card, PageTitle, inputClass } from "@/components/ui";
import { ALERT_KINDS, type AlertKind } from "@/lib/alerts";
import { formatDay, formatShort, istDay } from "@/lib/dates";
import { reportLines, reportTitle, type WeeklyReport } from "@/lib/report";
import { buildReportNow, refreshReports, saveAlertPrefs, useReports } from "@/lib/reportsClient";
import { ApiError } from "@/lib/sync";

function Report({ r }: { r: WeeklyReport }) {
  const sections = reportLines(r);
  const last = sections.at(-1)!;
  return (
    <article className="rounded-2xl border border-line bg-surface p-4 print:border-0 print:p-0" aria-label={reportTitle(r)}>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-extrabold">{reportTitle(r)}</h2>
          <p className="text-sm text-ink-soft">
            {r.complete ? "Full week" : "Week in progress"} · built {formatDay(istDay(r.generatedAt))}
          </p>
        </div>
        <StatusChip status={r.status} />
      </header>

      <div className="mt-3 rounded-xl bg-accent-bg p-3">
        <h3 className="text-sm font-extrabold">{last.heading}</h3>
        <p className="mt-0.5 text-base font-bold">{last.lines[0]}</p>
      </div>

      <div className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2 print:grid-cols-2">
        {sections.slice(0, -1).map((s) => (
          <section key={s.heading} className="min-w-0 break-inside-avoid">
            <h3 className="text-sm font-extrabold text-ink-soft">{s.heading}</h3>
            <ul className="mt-1 space-y-1 text-[15px]">
              {s.lines.map((l, i) => (
                <li key={i} className={s.heading === "Her Sunday note" ? "font-bold" : ""}>
                  {s.heading === "Her Sunday note" ? `“${l}”` : l}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <p className="mt-4 hidden text-xs text-ink-soft print:block">Board Prep Tracker · mood and sleep are weekly averages only; her notes appear only if she chose to share them.</p>
    </article>
  );
}

function AlertSettings() {
  const { prefs, alerts } = useReports();
  const [error, setError] = useState("");
  const toggle = (kind: AlertKind) => {
    setError("");
    saveAlertPrefs({ ...prefs, [kind]: !prefs[kind] }).catch((e) => setError(e instanceof ApiError ? e.message : "That couldn't be saved. Check the internet and try again."));
  };
  return (
    <Card className="no-print">
      <h2 className="font-extrabold">Alerts</h2>
      <p className="text-sm text-ink-soft">Checked every evening. At most one alert a day, shown at the top of your dashboard. Switch off any you don&apos;t want.</p>
      <ul className="mt-2 divide-y divide-line">
        {ALERT_KINDS.map((k) => (
          <li key={k.id}>
            <label className="flex min-h-14 cursor-pointer items-center gap-3 py-2">
              <input type="checkbox" className="size-6 shrink-0 accent-[var(--primary)]" checked={prefs[k.id]} onChange={() => toggle(k.id)} />
              <span className="min-w-0">
                <span className="block font-bold">{k.label}</span>
                <span className="block text-sm text-ink-soft">{k.hint}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      {error && (
        <p className="text-sm font-bold text-warn" role="alert">
          {error}
        </p>
      )}
      {alerts.length > 0 && (
        <>
          <h3 className="mt-3 text-sm font-bold text-ink-soft">Recent alerts</h3>
          <ul className="mt-1 space-y-1 text-sm">
            {alerts.slice(0, 8).map((a) => (
              <li key={a.day}>
                <b>{formatShort(a.day)}</b> · {a.title}
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

function Reports() {
  const { reports, loadedAt } = useReports();
  const [picked, setPicked] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    void refreshReports();
  }, []);

  const shown = reports.find((r) => r.weekStart === picked) ?? reports[0];
  const build = async () => {
    setBusy(true);
    setError("");
    try {
      const r = await buildReportNow();
      setPicked(r.weekStart);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "The report couldn't be built. Check the internet and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto w-full max-w-4xl px-3 py-4 sm:px-5 print:max-w-none print:p-0">
      <div className="no-print">
        <PageTitle title="Reports" sub="A one-page report is saved here every Sunday evening. Past weeks are kept." />
        <div className="mb-3 flex flex-wrap items-end gap-2">
          {reports.length > 0 && (
            <label className="min-w-0 flex-1 basis-56">
              <span className="mb-1 block text-sm font-bold">Week</span>
              <select className={inputClass} value={shown?.weekStart ?? ""} onChange={(e) => setPicked(e.target.value)}>
                {reports.map((r) => (
                  <option key={r.weekStart} value={r.weekStart}>
                    {formatShort(r.weekStart)} to {formatDay(r.weekEnd)}
                    {r.complete ? "" : " (in progress)"}
                  </option>
                ))}
              </select>
            </label>
          )}
          <Button variant="soft" onClick={() => void build()} disabled={busy}>
            {busy ? "Building…" : "Build this week's so far"}
          </Button>
          {shown && <Button onClick={() => window.print()}>Download report (PDF)</Button>}
        </div>
        {shown && <p className="mb-2 text-xs text-ink-soft">“Download report (PDF)” opens the print screen: choose “Save as PDF”.</p>}
        {error && (
          <p className="mb-2 text-sm font-bold text-warn" role="alert">
            {error}
          </p>
        )}
      </div>

      {shown ? (
        <Report r={shown} />
      ) : (
        <Card className="no-print">
          <p className="font-bold">{loadedAt ? "No report yet." : "Looking for reports…"}</p>
          <p className="text-sm text-ink-soft">The first one arrives on Sunday evening. You can also build one now from the week so far.</p>
        </Card>
      )}

      <div className="mt-3">
        <AlertSettings />
      </div>
    </main>
  );
}

export default whenReady(Reports);
