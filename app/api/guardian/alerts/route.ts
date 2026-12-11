import { isValidDay } from "@/lib/dates";
import { HttpError, json, readJson, requireDevice, route, str } from "@/lib/server/http";
import { markAlertSeen, setPrefs } from "@/lib/server/reports";

/** Marks an alert as read, or saves which kinds of alert he wants. Guardian only. */
export const POST = route(
  async ({ req, db }) => {
    const me = await requireDevice(req, db, "guardian");
    const body = await readJson(req, 2_000);
    if (body.prefs !== undefined) return json({ prefs: await setPrefs(db, me.studentId, body.prefs) });
    const day = str(body.seen, 10);
    if (!isValidDay(day)) throw new HttpError(400, "bad_request", "That request couldn't be read.");
    await markAlertSeen(db, me.studentId, day);
    return json({ ok: true });
  },
  { write: true },
);
