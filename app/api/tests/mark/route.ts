import { json, readJson, requireDevice, route, str } from "@/lib/server/http";
import { saveMarking } from "@/lib/server/tests";

/** Guardian: save marks and comments while checking. */
export const POST = route(
  async ({ req, db }) => {
    const me = await requireDevice(req, db);
    const b = await readJson(req, 400_000);
    return json({ test: await saveMarking(db, me, str(b.id, 80), b.marking) });
  },
  { write: true },
);
