import { isValidDay, istDay, weekStart } from "@/lib/dates";
import { HttpError, json, readJson, requireDevice, route, str } from "@/lib/server/http";
import { generateReport, getPrefs, listAlerts, listReports } from "@/lib/server/reports";

/** Saved weekly reports, recent alerts and alert settings. Guardian only. */
export const GET = route(async ({ req, db }) => {
  const me = await requireDevice(req, db, "guardian");
  const [reports, alerts, prefs] = await Promise.all([listReports(db, me.studentId), listAlerts(db, me.studentId), getPrefs(db, me.studentId)]);
  return json({ reports, alerts, prefs });
});

/** Builds (or rebuilds) one week's report now, e.g. the week in progress. */
export const POST = route(
  async ({ req, db }) => {
    const me = await requireDevice(req, db, "guardian");
    const body = await readJson(req, 2_000);
    const today = istDay();
    const asked = str(body.weekStart, 10);
    const week = asked ? asked : weekStart(today);
    if (!isValidDay(week) || weekStart(week) !== week || week > today) throw new HttpError(400, "bad_request", "That isn't a week that can be reported on.");
    return json({ report: await generateReport(db, me.studentId, week) });
  },
  { write: true },
);
