import { json, readJson, requireDevice, route, str } from "@/lib/server/http";
import { submitTest } from "@/lib/server/tests";

/** Student: hand the test in. Multiple-choice questions are marked on the server. */
export const POST = route(
  async ({ req, db }) => {
    const me = await requireDevice(req, db);
    const b = await readJson(req, 400_000);
    return json({ test: await submitTest(db, me, str(b.id, 80), { answers: b.answers, timeUsedSec: typeof b.timeUsedSec === "number" ? b.timeUsedSec : undefined, auto: b.auto === true }) });
  },
  { write: true },
);
