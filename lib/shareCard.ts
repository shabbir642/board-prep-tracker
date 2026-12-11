"use client";

// Draws the Sunday check-in card as an image and hands it to the tablet's share sheet
// (e.g. WhatsApp). Everything happens on the device; nothing is uploaded.

export interface SundayCardData {
  name: string;
  weekLabel: string; // "14–20 Dec"
  hours: string; // "18 h 30 m"
  behind: string[]; // chapter names
  note: string;
}

export function sundayText(d: SundayCardData): string {
  const behind = d.behind.length ? `Behind plan: ${d.behind.slice(0, 5).join(", ")}${d.behind.length > 5 ? ` +${d.behind.length - 5} more` : ""}` : "Behind plan: nothing. On track.";
  return [`${d.name ? `${d.name}'s` : "My"} Sunday check-in (${d.weekLabel})`, `Hours studied: ${d.hours}`, behind, d.note ? `My note: ${d.note}` : ""].filter(Boolean).join("\n");
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width <= maxWidth) line = next;
    else {
      if (line) lines.push(line);
      line = w;
      if (lines.length === maxLines) break;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  else if (lines.length === maxLines) lines[maxLines - 1] = `${lines[maxLines - 1].replace(/.{2}$/, "")}…`;
  return lines;
}

export async function sundayImage(d: SundayCardData): Promise<Blob | null> {
  const W = 1080;
  const H = 1080;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  await document.fonts?.ready;
  const font = getComputedStyle(document.body).fontFamily || "sans-serif";
  const ink = "#1f2937";
  const soft = "#5b6472";

  ctx.fillStyle = "#fbf7ee";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#27457a";
  ctx.fillRect(0, 0, W, 16);

  ctx.textBaseline = "top";
  ctx.fillStyle = "#27457a";
  ctx.font = `800 34px ${font}`;
  ctx.fillText("SUNDAY CHECK-IN", 80, 84);
  ctx.fillStyle = ink;
  ctx.font = `800 64px ${font}`;
  ctx.fillText(d.name ? `${d.name}'s week` : "My week", 80, 134);
  ctx.fillStyle = soft;
  ctx.font = `600 34px ${font}`;
  ctx.fillText(d.weekLabel, 80, 214);

  const box = (y: number, h: number) => {
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#e6dfcf";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(60, y, W - 120, h, 28);
    ctx.fill();
    ctx.stroke();
  };
  const label = (text: string, y: number) => {
    ctx.fillStyle = soft;
    ctx.font = `800 28px ${font}`;
    ctx.fillText(text.toUpperCase(), 100, y);
  };

  box(290, 190);
  label("Hours studied this week", 322);
  ctx.fillStyle = "#27457a";
  ctx.font = `800 84px ${font}`;
  ctx.fillText(d.hours, 100, 366);

  box(510, 230);
  label("Chapters behind plan", 542);
  ctx.fillStyle = ink;
  ctx.font = `700 38px ${font}`;
  const behind = d.behind.length ? d.behind.join(", ") : "None. On track.";
  wrap(ctx, behind, W - 200, 3).forEach((l, i) => ctx.fillText(l, 100, 588 + i * 48));

  box(770, 230);
  label("My note", 802);
  ctx.fillStyle = ink;
  ctx.font = `600 38px ${font}`;
  wrap(ctx, d.note || "—", W - 200, 3).forEach((l, i) => ctx.fillText(l, 100, 848 + i * 48));

  ctx.fillStyle = soft;
  ctx.font = `600 26px ${font}`;
  ctx.fillText("Board Prep Tracker", 80, 1024);

  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), "image/png"));
}

export type ShareResult = "shared" | "shared_text" | "downloaded" | "cancelled";

/** Image plus text where the browser allows it, then text only, then a saved image. */
export async function shareSunday(d: SundayCardData): Promise<ShareResult> {
  const text = sundayText(d);
  const blob = await sundayImage(d);
  const file = blob ? new File([blob], "sunday-check-in.png", { type: "image/png" }) : null;
  try {
    if (file && navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], text, title: "Sunday check-in" });
      return "shared";
    }
    if (navigator.share) {
      await navigator.share({ text, title: "Sunday check-in" });
      return "shared_text";
    }
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") return "cancelled";
    // Fall through to saving the image.
  }
  if (blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "sunday-check-in.png";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  try {
    await navigator.clipboard?.writeText(text);
  } catch {
    /* clipboard is optional */
  }
  return "downloaded";
}
