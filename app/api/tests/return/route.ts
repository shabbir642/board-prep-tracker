import { json, readJson, requireDevice, route, str } from "@/lib/server/http";
import { returnTest } from "@/lib/server/tests";

/** Guardian: return the checked test, which opens marks, comments and model answers to her. */
export const POST = route(
  async ({ req, db }) => {
    const me = await requireDevice(req, db);
    const b = await readJson(req, 400_000);
    return json({ test: await returnTest(db, me, str(b.id, 80), b.marking) });
  },
  { write: true },
);
