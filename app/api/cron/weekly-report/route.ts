import { istDay } from "@/lib/dates";
import { requireCron } from "@/lib/server/cron";
import { json, route } from "@/lib/server/http";
import { generateReport, studentIds, weekToReport } from "@/lib/server/reports";

/** Sunday evening (IST): builds and saves the week's report for the Guardian's Reports page. */
export const GET = route(async ({ req, db }) => {
  requireCron(req);
  const now = Date.now();
  const week = weekToReport(istDay(now));
  let reports = 0;
  for (const id of await studentIds(db)) {
    await generateReport(db, id, week, now);
    reports++;
  }
  return json({ ok: true, week, reports });
});
