"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { chapterById, ncertLink } from "@/data/chapters";
import { clatLinkFor } from "@/data/clatLinks";
import { subjectById } from "@/data/subjects";
import { completeTask, partialTask, skipTask, undoTask } from "@/lib/actions";
import { formatDay } from "@/lib/dates";
import { SKIP_REASONS, type PlanTask } from "@/lib/types";
import { minutesLabel, titleOf } from "@/lib/view";

function startLink(t: PlanTask): { href: string; label: string } | null {
  if (t.kind === "drill") return { href: `/drills?task=${encodeURIComponent(t.id)}`, label: "Start drill" };
  if (t.kind === "mock") return { href: `/papers?paper=${encodeURIComponent(t.paperId ?? "")}`, label: "Open timer" };
  if (t.kind === "check_paper") return { href: `/papers?paper=${encodeURIComponent(t.paperId ?? "")}`, label: "Log score" };
  if (t.kind === "test") return { href: `/tests/attempt?id=${encodeURIComponent(t.testId ?? "")}`, label: "Open test" };
  if (t.kind === "exam_eve") return { href: `/exam-admin?eve=${t.subject}`, label: "Open checklist" };
  if (t.kind === "clat" && !t.chapterId) return { href: "/clat?log=1", label: "Log article" };
  return null;
}

/** A task as one line. Tapping it opens the full row with its buttons. */
export function TaskItem({ task, showClat }: { task: PlanTask; showClat: boolean }) {
  const [open, setOpen] = useState(false);
  const subject = subjectById(task.subject);
  if (open) return <TaskRow task={task} showClat={showClat} onCollapse={() => setOpen(false)} />;
  return (
    <li>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-expanded={false}
        className="flex min-h-13 w-full items-center gap-3 rounded-2xl border border-line bg-surface px-3.5 text-left"
      >
        <span className="size-2.5 shrink-0 rounded-full" style={{ background: subject.color }} aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-extrabold leading-tight">{titleOf(task)}</span>
          <span className="block truncate text-xs text-ink-soft">
            {subject.name} · {task.action}
          </span>
        </span>
        {task.optional && <span className="shrink-0 rounded-full bg-surface-2 px-2 py-0.5 text-xs font-bold text-ink-soft">Optional</span>}
        {task.minutes > 0 && <span className="shrink-0 text-sm font-bold text-ink-soft">{minutesLabel(task.minutes)}</span>}
        <Icon name="chevron" size={18} className="shrink-0 rotate-90 text-ink-soft" />
      </button>
    </li>
  );
}

export function TaskRow({ task, showClat, hero = false, onCollapse }: { task: PlanTask; showClat: boolean; hero?: boolean; onCollapse?: () => void }) {
  const subject = subjectById(task.subject);
  const [asking, setAsking] = useState(false);
  const [clatOpen, setClatOpen] = useState(false);
  const [dx, setDx] = useState(0);
  const drag = useRef<{ x: number; y: number; active: boolean } | null>(null);
  const acted = task.status !== "todo";
  const link = startLink(task);
  const clat = showClat ? clatLinkFor(task.chapterId) : undefined;
  const isExam = task.kind === "exam";
  const chapter = task.chapterId ? chapterById(task.chapterId) : undefined;
  const book = chapter && chapter.book !== "none" ? ncertLink(chapter) : undefined;
  // The big button on the "Start here" card: the task's own screen, else a timer of its length.
  const timed = !link && task.minutes >= 15;
  const start = hero && !acted && !isExam ? (link ?? (timed ? { href: `/focus?task=${encodeURIComponent(task.id)}`, label: `Start ${minutesLabel(task.minutes)} timer` } : null)) : null;

  // Swipe right to mark done. Vertical scrolling is left alone (touch-action: pan-y).
  const onDown = (e: React.PointerEvent) => {
    if (acted || isExam || e.pointerType === "mouse") return;
    drag.current = { x: e.clientX, y: e.clientY, active: false };
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const mx = e.clientX - d.x;
    const my = e.clientY - d.y;
    if (!d.active && Math.abs(mx) > 12 && Math.abs(mx) > Math.abs(my) * 1.5) d.active = true;
    if (d.active) setDx(Math.max(0, Math.min(160, mx)));
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.active && dx > 96) completeTask(task.id);
    setDx(0);
  };

  return (
    <li className="relative overflow-hidden rounded-2xl">
      {dx > 0 && (
        <div className="absolute inset-0 flex items-center gap-2 rounded-2xl bg-good px-4 font-bold text-white" aria-hidden="true">
          <Icon name="check" /> {dx > 96 ? "Release: done" : "Done"}
        </div>
      )}
      <div
        className={`relative rounded-2xl border border-line bg-surface ${hero ? "p-4 wide:p-5" : "p-3"} ${acted ? "opacity-75" : ""}`}
        style={{ transform: dx ? `translateX(${dx}px)` : undefined, touchAction: "pan-y", borderLeft: hero ? undefined : `6px solid ${subject.color}` }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-bold">
          {hero && <span className="text-sm text-primary">Start here</span>}
          <span className="rounded-full px-2 py-0.5" style={{ background: subject.colorBg, color: subject.color }}>
            {subject.name}
          </span>
          {task.minutes > 0 && (
            <span className="inline-flex items-center gap-1 text-ink-soft">
              <Icon name="clock" size={14} />
              {minutesLabel(task.minutes)}
            </span>
          )}
          {task.optional && <span className="rounded-full bg-surface-2 px-2 py-0.5 text-ink-soft">Optional</span>}
          {task.movedFrom && !acted && <span className="text-ink-soft">moved from {formatDay(task.movedFrom)}</span>}
          {clat && (
            <button
              type="button"
              onClick={() => setClatOpen(!clatOpen)}
              aria-expanded={clatOpen}
              className="-my-2 inline-flex min-h-11 items-center gap-1 rounded-full px-2 text-ink-soft"
            >
              <Icon name="scale" size={14} /> CLAT
            </button>
          )}
          {onCollapse && (
            <button type="button" onClick={onCollapse} aria-expanded={true} className="-my-2 ml-auto inline-flex min-h-11 items-center gap-1 rounded-xl px-2 text-ink-soft">
              Close <Icon name="chevron" size={16} className="-rotate-90" />
            </button>
          )}
        </div>

        <p className={`mt-1 font-extrabold ${hero ? "text-2xl leading-tight wide:text-3xl" : "text-base leading-snug"} ${task.status === "done" ? "line-through decoration-2" : ""}`}>
          {titleOf(task)}
        </p>
        <p className="text-sm text-ink-soft">{task.action}</p>

        {clat && clatOpen && (
          <div className="mt-2 rounded-xl bg-surface-2 p-2.5 text-sm">
            <p>
              <span className="font-bold">Why this helps CLAT:</span> {clat.why}
            </p>
            <p className="mt-1">
              <span className="font-bold">One tiny thing:</span> {clat.microAction}
            </p>
          </div>
        )}

        {isExam ? null : acted ? (
          <div className="mt-2 flex items-center justify-between gap-2">
            <span className={`inline-flex items-center gap-1.5 text-sm font-bold ${task.status === "done" ? "text-good" : "text-ink-soft"}`}>
              {task.status === "done" && (
                <span className="anim-pop inline-flex">
                  <Icon name="check" size={18} />
                </span>
              )}
              {task.status === "done" ? "Done" : task.status === "partial" ? "Partly done: the rest comes back later" : "Skipped: it will come back another day"}
            </span>
            <button type="button" onClick={() => undoTask(task.id)} className="min-h-11 rounded-xl px-3 text-sm font-bold text-primary">
              Undo
            </button>
          </div>
        ) : asking ? (
          <div className="mt-2">
            <p className="mb-1.5 text-sm font-bold">No problem. What got in the way?</p>
            <div className="flex flex-wrap gap-2">
              {SKIP_REASONS.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    skipTask(task.id, r.id);
                    setAsking(false);
                  }}
                  className="min-h-12 rounded-xl border border-line bg-surface-2 px-3 text-sm font-bold"
                >
                  {r.label}
                </button>
              ))}
              <button type="button" onClick={() => setAsking(false)} className="min-h-12 rounded-xl px-3 text-sm font-bold text-primary">
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className={`flex flex-wrap items-center gap-2 ${hero ? "mt-3.5" : "mt-2.5"}`}>
            {start ? (
              <Link href={start.href} className="inline-flex min-h-13 items-center gap-1 rounded-xl bg-primary px-5 text-base font-bold text-primary-ink">
                {start.label} <Icon name="chevron" size={18} />
              </Link>
            ) : link ? (
              <Link href={link.href} className="inline-flex min-h-12 items-center gap-1 rounded-xl bg-primary px-4 text-[15px] font-bold text-primary-ink">
                {link.label} <Icon name="chevron" size={18} />
              </Link>
            ) : null}
            {book && (
              <a
                href={book.url}
                target="_blank"
                rel="noreferrer"
                title={book.exact ? "Opens this chapter on ncert.nic.in" : "Opens the book's page on ncert.nic.in; pick the chapter there"}
                className="inline-flex min-h-12 items-center gap-1.5 rounded-xl border border-line bg-surface-2 px-4 text-[15px] font-bold"
              >
                <Icon name="link" size={16} /> {book.exact ? "Open chapter" : "Open book"}
              </a>
            )}
            <button
              type="button"
              onClick={() => completeTask(task.id)}
              className={`inline-flex min-h-12 items-center gap-1.5 rounded-xl px-4 text-[15px] font-bold ${
                link || start ? "border border-line bg-surface-2 text-ink" : "bg-primary text-primary-ink"
              }`}
            >
              <Icon name="check" size={18} /> Done
            </button>
            {!task.optional && (
              <button type="button" onClick={() => partialTask(task.id)} className="min-h-12 rounded-xl border border-line bg-surface-2 px-4 text-[15px] font-bold">
                Partly
              </button>
            )}
            <button type="button" onClick={() => setAsking(true)} className="min-h-12 rounded-xl px-3 text-[15px] font-bold text-ink-soft">
              Skip
            </button>
            {timed && !start && (
              <Link
                href={`/focus?task=${encodeURIComponent(task.id)}`}
                className="ml-auto inline-flex min-h-12 items-center gap-1 rounded-xl px-2 text-sm font-bold text-primary"
              >
                <Icon name="clock" size={16} /> Focus timer
              </Link>
            )}
          </div>
        )}
      </div>
    </li>
  );
}
