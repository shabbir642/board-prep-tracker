import { json, readJson, requireDevice, route, str } from "@/lib/server/http";
import { deleteTest } from "@/lib/server/tests";

/** Guardian: remove a draft, a template or a test she hasn't started. */
export const POST = route(
  async ({ req, db }) => {
    const me = await requireDevice(req, db);
    const b = await readJson(req, 2000);
    await deleteTest(db, me, str(b.id, 80));
    return json({ ok: true });
  },
  { write: true },
);
