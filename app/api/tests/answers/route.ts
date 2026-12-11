import { json, readJson, requireDevice, route, str } from "@/lib/server/http";
import { saveAnswers } from "@/lib/server/tests";

/** Student: autosave answers while the test is in progress. */
export const POST = route(
  async ({ req, db }) => {
    const me = await requireDevice(req, db);
    const b = await readJson(req, 400_000);
    await saveAnswers(db, me, str(b.id, 80), b.answers);
    return json({ ok: true });
  },
  { write: true },
);
