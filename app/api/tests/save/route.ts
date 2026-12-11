import { json, readJson, requireDevice, route, str } from "@/lib/server/http";
import { saveTest } from "@/lib/server/tests";

/** Guardian: create or edit a test, as a draft, a template, or assigned to her. */
export const POST = route(
  async ({ req, db }) => {
    const me = await requireDevice(req, db);
    const b = await readJson(req, 400_000);
    return json({ test: await saveTest(db, me, { id: str(b.id, 80), spec: b.spec, key: b.key, assign: b.assign === true, isTemplate: b.isTemplate === true }) });
  },
  { write: true },
);
