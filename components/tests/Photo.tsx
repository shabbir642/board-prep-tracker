"use client";

import { useEffect, useState } from "react";
import { blobGet } from "@/lib/store";
import { photoKey } from "@/lib/testsClient";

/** One answer photo. On her tablet the local copy is used first, so it shows even when offline. */
export function AnswerPhoto({ id, label, onRemove }: { id: string; label: string; onRemove?: () => void }) {
  const [src, setSrc] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [big, setBig] = useState(false);

  useEffect(() => {
    let url: string | null = null;
    let live = true;
    void blobGet(photoKey(id))
      .catch(() => undefined)
      .then((blob) => {
        if (!live) return;
        if (blob) {
          url = URL.createObjectURL(blob);
          setSrc(url);
        } else setSrc(`/api/tests/photo?id=${encodeURIComponent(id)}`);
      });
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [id]);

  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open]);

  if (!src) return <span className="grid size-24 place-items-center rounded-xl border border-line bg-surface-2 text-xs text-ink-soft">Loading…</span>;
  return (
    <span className="relative inline-block">
      <button type="button" onClick={() => setOpen(true)} className="block overflow-hidden rounded-xl border border-line" aria-label={`Open ${label}`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- a private, authorised image that must not go through the optimiser */}
        <img src={src} alt={label} className="size-24 object-cover" loading="lazy" />
      </button>
      {onRemove && (
        <button type="button" onClick={onRemove} className="absolute -right-2 -top-2 grid size-11 place-items-center" aria-label={`Remove ${label}`}>
          <span className="grid size-7 place-items-center rounded-full border border-line bg-surface text-sm font-bold">×</span>
        </button>
      )}
      {open && (
        <div className="fixed inset-0 z-50 flex flex-col bg-black/90" role="dialog" aria-modal="true" aria-label={label}>
          <div className="flex items-center justify-between gap-2 p-2">
            <button type="button" className="min-h-12 rounded-xl bg-white/15 px-4 font-bold text-white" onClick={() => setBig(!big)}>
              {big ? "Fit to screen" : "Zoom in"}
            </button>
            <button type="button" className="min-h-12 rounded-xl bg-white/15 px-4 font-bold text-white" onClick={() => setOpen(false)} autoFocus>
              Close
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-auto" style={{ touchAction: "pan-x pan-y pinch-zoom" }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- see above */}
            <img src={src} alt={label} className={big ? "max-w-none" : "mx-auto max-h-full max-w-full object-contain"} style={big ? { width: "200%" } : undefined} />
          </div>
        </div>
      )}
    </span>
  );
}
