import { json, readJson, requireDevice, route, str } from "@/lib/server/http";
import { startTest } from "@/lib/server/tests";

/** Student: start the clock on a test. */
export const POST = route(
  async ({ req, db }) => {
    const me = await requireDevice(req, db);
    const b = await readJson(req, 2000);
    return json({ test: await startTest(db, me, str(b.id, 80)), now: Date.now() });
  },
  { write: true },
);
