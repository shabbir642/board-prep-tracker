import { requireCron } from "@/lib/server/cron";
import { json, route } from "@/lib/server/http";
import { runAlerts, studentIds } from "@/lib/server/reports";

/** Every evening (IST): raises at most one alert for the Guardian's dashboard. */
export const GET = route(async ({ req, db }) => {
  requireCron(req);
  const now = Date.now();
  let raised = 0;
  for (const id of await studentIds(db)) if (await runAlerts(db, id, now)) raised++;
  // What the alert says is the Guardian's to read, not this job's caller's.
  return json({ ok: true, raised });
});
