import { HttpError, json, readJson, requireDevice, route } from "@/lib/server/http";
import { MAX_PUSH, push, type PushItem } from "@/lib/server/sync";

export const POST = route(
  async ({ req, db }) => {
    const me = await requireDevice(req, db);
    const b = await readJson(req, 4_000_000);
    if (!Array.isArray(b.records) || b.records.length > MAX_PUSH) throw new HttpError(400, "bad_request", "Send up to 500 records at a time.");
    return json(await push(db, me, b.records as PushItem[]));
  },
  { write: true },
);
