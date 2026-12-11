import { LIMITS } from "@/lib/testModel";
import { HttpError, json, requireDevice, route } from "@/lib/server/http";
import { getPhoto, putPhoto } from "@/lib/server/tests";

/** A photo of a handwritten answer. Private: only devices linked to this student, never cached by anything shared. */
export const GET = route(async ({ req, db }) => {
  const me = await requireDevice(req, db);
  const photo = await getPhoto(db, me, new URL(req.url).searchParams.get("id") ?? "");
  return new Response(photo.data as BodyInit, {
    headers: { "Content-Type": photo.mime, "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff", "Content-Disposition": "inline" },
  });
});

/** Student: upload one compressed photo. The body is the image itself; ids travel in the query string. */
export const POST = route(
  async ({ req, db }) => {
    const me = await requireDevice(req, db);
    const q = new URL(req.url).searchParams;
    const declared = Number(req.headers.get("content-length") ?? 0);
    if (declared > LIMITS.photoBytes) throw new HttpError(413, "too_large", "That photo is too large. Try taking it again.");
    const bytes = new Uint8Array(await req.arrayBuffer());
    await putPhoto(db, me, { id: q.get("id") ?? "", testId: q.get("test") ?? "", slotId: q.get("slot") ?? "", bytes });
    return json({ ok: true });
  },
  { write: true },
);
