"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Icon } from "@/components/Icon";
import { whenReady } from "@/components/ready";
import { Button, Card, Chip, EmptyState, PageTitle, ProgressRing, inputClass } from "@/components/ui";
import { BOOKS, CHAPTERS, NUMERICAL_TOPICS, WRITING_FORMATS, chaptersOf, ncertLink, shortTitle, type ChapterSeed } from "@/data/chapters";
import { clatLinkFor } from "@/data/clatLinks";
import { subjectById, type SubjectId } from "@/data/subjects";
import { bumpChecklist, progressOf, saveProgress, uid } from "@/lib/actions";
import { atRisk, coverage } from "@/lib/coverage";
import { daysBetween, formatDay, weekStart } from "@/lib/dates";
import { rankAll, type Level } from "@/lib/priority";
import { useSettings } from "@/lib/settings";
import { put, remove, useTable } from "@/lib/store";
import { STATUS_LABEL, STATUS_ORDER, type ChapterProgress } from "@/lib/types";
import { useToday } from "@/lib/useToday";

const LEVEL_STYLE: Record<Level, string> = {
  High: "bg-accent-bg text-ink",
  Medium: "bg-surface-2 text-ink",
  Low: "bg-surface-2 text-ink-soft",
};

function ChapterRow({ c, p, level, starred, color, showClat }: { c: ChapterSeed; p: ChapterProgress; level: Level; starred: boolean; color: string; showClat: boolean }) {
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState<string | null>(null);
  const link = ncertLink(c);
  const clat = showClat ? clatLinkFor(c.id) : undefined;
  const hasBook = c.book !== "none";

  return (
    <li className={`rounded-2xl border border-line bg-surface ${p.hidden ? "opacity-60" : ""}`}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex min-h-14 w-full items-center gap-3 p-3 text-left">
        <span className="min-w-0 flex-1">
          <span className="block font-extrabold leading-snug">{shortTitle(c)}</span>
          <span className="mt-1 flex flex-wrap items-center gap-1.5">
            <Chip className={LEVEL_STYLE[level]}>{level}</Chip>
            {starred && <Chip className="bg-accent-bg text-ink">★ repeated across years</Chip>}
            <span className="text-xs text-ink-soft">
              {c.always ? "in every paper" : `${c.appearances} appearances in 2024–26`}
              {p.lowPriority ? " · marked low priority" : ""}
              {p.hidden ? " · hidden" : ""}
            </span>
            {clat && (
              <span className="inline-flex items-center gap-1 text-xs font-bold text-ink-soft">
                <Icon name="scale" size={13} /> CLAT
              </span>
            )}
          </span>
        </span>
        <span className="shrink-0 rounded-full px-2.5 py-1 text-xs font-bold" style={p.status === "not_started" ? undefined : { background: color, color: "var(--surface)" }}>
          {STATUS_LABEL[p.status]}
        </span>
        <Icon name="chevron" size={18} className={`shrink-0 text-ink-soft transition-transform ${open ? "rotate-90" : ""}`} />
      </button>

      {open && (
        <div className="space-y-3 border-t border-line p-3">
          <fieldset>
            <legend className="mb-1 text-sm font-bold">Where are you with this chapter?</legend>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
              {STATUS_ORDER.map((st) => (
                <button
                  key={st}
                  type="button"
                  aria-pressed={p.status === st}
                  onClick={() => saveProgress(c.id, { status: st })}
                  className={`min-h-12 rounded-xl border px-2 text-sm font-bold ${p.status === st ? "border-transparent" : "border-line bg-surface"}`}
                  style={p.status === st ? { background: color, color: "var(--surface)" } : undefined}
                >
                  {STATUS_LABEL[st]}
                </button>
              ))}
            </div>
          </fieldset>

          <label className="block">
            <span className="mb-1 flex justify-between text-sm font-bold">
              <span>Confidence</span>
              <span className="text-ink-soft">{p.confidence} of 5</span>
            </span>
            <input
              type="range"
              min={1}
              max={5}
              step={1}
              value={p.confidence}
              onChange={(e) => saveProgress(c.id, { confidence: Number(e.target.value) })}
              className="h-12 w-full"
              style={{ accentColor: color }}
              aria-label={`Confidence in ${shortTitle(c)}`}
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-sm font-bold">Notes</span>
            <textarea
              className={`${inputClass} min-h-20 py-2`}
              value={notes ?? p.notes}
              onChange={(e) => setNotes(e.target.value)}
              onBlur={() => {
                if (notes !== null && notes !== p.notes) saveProgress(c.id, { notes }, { replan: false });
                setNotes(null);
              }}
              maxLength={500}
              placeholder="Anything to remember: weak spots, page numbers, key terms"
            />
          </label>

          {clat && (
            <div className="rounded-xl bg-surface-2 p-2.5 text-sm">
              <p>
                <span className="font-bold">⚖ Why this helps CLAT:</span> {clat.why}
              </p>
              <p className="mt-1">
                <span className="font-bold">One tiny thing:</span> {clat.microAction}
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {hasBook && (
              <a
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-12 items-center gap-1.5 rounded-xl bg-surface-2 px-4 text-sm font-bold"
              >
                <Icon name="link" size={16} /> Open NCERT chapter
              </a>
            )}
            <Button variant="ghost" size="sm" onClick={() => saveProgress(c.id, { lowPriority: !p.lowPriority })}>
              {p.lowPriority ? "Back to normal priority" : "Mark low priority"}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => saveProgress(c.id, { hidden: !p.hidden })}>
              {p.hidden ? "Show in plan" : "Hide chapter"}
            </Button>
          </div>
          {hasBook && (
            <p className="text-xs text-ink-soft">
              {link.exact ? `Opens this chapter in ${BOOKS[c.book].title} on ncert.nic.in.` : `Opens the official page for ${BOOKS[c.book].title} on ncert.nic.in; pick the chapter there.`}
            </p>
          )}
        </div>
      )}
    </li>
  );
}

function MapChecklist({ subject }: { subject: SubjectId }) {
  const items = useTable("checklist").filter((i) => i.kind === "map" && i.subject === subject);
  const [text, setText] = useState("");
  const add = () => {
    const label = text.trim();
    if (!label) return;
    put("checklist", { id: uid(), updatedAt: 0, kind: "map", subject, key: label.toLowerCase(), label, done: false, count: 0 });
    setText("");
  };
  return (
    <Card>
      <h2 className="font-extrabold">Map practice</h2>
      <p className="text-sm text-ink-soft">Add each item you practise, then tick it once you can place it without looking.</p>
      <div className="mt-2 flex gap-2">
        <input
          className={inputClass}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
          placeholder={subject === "history" ? "e.g. Harappa, Hampi, Dandi" : "e.g. Major sea ports, iron ore belts"}
          maxLength={80}
          aria-label="Map item"
        />
        <Button onClick={add} disabled={!text.trim()}>
          Add
        </Button>
      </div>
      {items.length ? (
        <ul className="mt-2 divide-y divide-line">
          {items.map((i) => (
            <li key={i.id} className="flex items-center gap-2">
              <label className="flex min-h-12 flex-1 items-center gap-3">
                <input type="checkbox" className="size-6 accent-[var(--primary)]" checked={i.done} onChange={(e) => put("checklist", { ...i, done: e.target.checked })} />
                <span className={i.done ? "text-ink-soft line-through" : ""}>{i.label}</span>
              </label>
              <button type="button" aria-label={`Remove ${i.label}`} onClick={() => remove("checklist", i.id)} className="grid size-11 place-items-center text-ink-soft">
                <Icon name="close" size={18} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-ink-soft">Nothing here yet. Add the first place you practise today.</p>
      )}
    </Card>
  );
}

function Counter({ label, count, target, onPlus, onMinus }: { label: string; count: number; target?: number; onPlus: () => void; onMinus: () => void }) {
  return (
    <li className="flex items-center gap-2 py-1">
      <span className="min-w-0 flex-1">
        <span className="font-bold">{label}</span>
        {target ? (
          <span className="ml-2 inline-flex gap-1 align-middle" aria-label={`${Math.min(count, target)} of ${target} attempts`}>
            {Array.from({ length: target }).map((_, i) => (
              <span key={i} className={`size-3 rounded-full ${i < count ? "bg-good" : "bg-line"}`} />
            ))}
          </span>
        ) : (
          <span className="ml-2 text-sm text-ink-soft">{count} done</span>
        )}
      </span>
      <button type="button" aria-label={`One fewer: ${label}`} onClick={onMinus} disabled={count === 0} className="grid size-11 place-items-center rounded-xl border border-line text-lg font-bold disabled:opacity-40">
        −
      </button>
      <button type="button" aria-label={`Add one: ${label}`} onClick={onPlus} className="grid size-11 place-items-center rounded-xl bg-primary text-lg font-bold text-primary-ink">
        +
      </button>
    </li>
  );
}

function EnglishPractice() {
  const items = useTable("checklist");
  const today = useToday();
  const ws = weekStart(today);
  const count = (kind: string, key: string) => items.find((i) => i.id === `${kind}:${key}`)?.count ?? 0;
  const weeks = items.filter((i) => i.kind === "reading").sort((a, b) => (a.key < b.key ? 1 : -1));
  return (
    <>
      <Card>
        <h2 className="font-extrabold">Writing formats</h2>
        <p className="text-sm text-ink-soft">Each format needs 3 practice attempts. Tap + after each one you write.</p>
        <ul className="mt-1 divide-y divide-line">
          {WRITING_FORMATS.map((f) => (
            <Counter key={f} label={f} count={count("writing", f)} target={3} onPlus={() => bumpChecklist("writing", f, "english")} onMinus={() => bumpChecklist("writing", f, "english", f, -1)} />
          ))}
        </ul>
      </Card>
      <Card>
        <h2 className="font-extrabold">Reading practice</h2>
        <p className="text-sm text-ink-soft">Unseen passages done this week. Two a week keeps comprehension sharp.</p>
        <ul className="mt-1">
          <Counter
            label="This week"
            count={count("reading", ws)}
            onPlus={() => bumpChecklist("reading", ws, "english", "Unseen passages")}
            onMinus={() => bumpChecklist("reading", ws, "english", "Unseen passages", -1)}
          />
        </ul>
        {weeks.filter((w) => w.key !== ws).length > 0 && (
          <p className="mt-1 text-xs text-ink-soft">
            Earlier weeks:{" "}
            {weeks
              .filter((w) => w.key !== ws)
              .slice(0, 6)
              .map((w) => `${formatDay(w.key).slice(4)}: ${w.count}`)
              .join(" · ")}
          </p>
        )}
      </Card>
    </>
  );
}

function EconomicsPractice() {
  const items = useTable("checklist");
  const count = (key: string) => items.find((i) => i.id === `numericals:${key}`)?.count ?? 0;
  return (
    <Card>
      <h2 className="font-extrabold">Numericals practice</h2>
      <p className="text-sm text-ink-soft">Tap + each time you finish a set of numericals on a topic.</p>
      <ul className="mt-1 divide-y divide-line">
        {NUMERICAL_TOPICS.map((t) => (
          <Counter key={t} label={t} count={count(t)} onPlus={() => bumpChecklist("numericals", t, "economics")} onMinus={() => bumpChecklist("numericals", t, "economics", t, -1)} />
        ))}
      </ul>
    </Card>
  );
}

function SubjectScreen({ id }: { id: SubjectId }) {
  const subject = subjectById(id);
  const s = useSettings();
  const today = useToday();
  const stored = useTable("chapters");
  const [showHidden, setShowHidden] = useState(false);

  const view = useMemo(() => {
    void stored;
    const prog = (cid: string) => progressOf(cid);
    const hidden = new Set(CHAPTERS.filter((c) => prog(c.id).hidden).map((c) => c.id));
    return {
      prog,
      ranks: rankAll(CHAPTERS, hidden),
      cover: coverage(CHAPTERS, prog, id),
      risk: atRisk(CHAPTERS, prog, s.examDates, today).filter((c) => c.subject === id),
    };
  }, [stored, id, s.examDates, today]);

  const list = chaptersOf(id);
  const visible = list.filter((c) => c.inSyllabus && !view.prog(c.id).hidden);
  const tucked = list.filter((c) => !c.inSyllabus || view.prog(c.id).hidden);
  const sorted = [...visible].sort((a, b) => (view.ranks.get(b.id)?.weight ?? 0) - (view.ranks.get(a.id)?.weight ?? 0));
  const examIn = daysBetween(today, s.examDates[id]);
  const showClat = s.clat;

  return (
    <>
      <PageTitle
        title={subject.name}
        sub={`${subject.maxMarks} marks · 3 hours · exam ${formatDay(s.examDates[id], true)}${examIn >= 0 ? ` (in ${examIn} days)` : ""}`}
        right={
          <Link href="/subjects" className="inline-flex min-h-11 items-center px-2 text-sm font-bold text-primary">
            All subjects
          </Link>
        }
      />

      <div className="grid gap-3 wide:grid-cols-[minmax(0,1fr)_20rem] wide:items-start">
        <div className="min-w-0 space-y-3">
          <Card>
            <div className="flex items-center gap-4">
              <ProgressRing value={view.cover} color={subject.color} size={76} label={`${subject.name} coverage`} />
              <div className="min-w-0">
                <p className="font-extrabold">Syllabus coverage</p>
                <p className="text-sm text-ink-soft">Weighted by priority, so High chapters count most. {subject.pattern}</p>
              </div>
            </div>
          </Card>

          {view.risk.length > 0 && (
            <Card className="border-accent bg-accent-bg">
              <p className="font-extrabold">Chapters at risk</p>
              <p className="text-sm">Low confidence with the exam within 14 days. A short revision of each will help most:</p>
              <p className="mt-1 text-sm font-bold">{view.risk.map(shortTitle).join(" · ")}</p>
            </Card>
          )}

          <section aria-label="Chapters">
            {sorted.length ? (
              <ul className="space-y-2">
                {sorted.map((c) => {
                  const r = view.ranks.get(c.id)!;
                  return <ChapterRow key={c.id} c={c} p={view.prog(c.id)} level={r.level} starred={r.starred} color={subject.color} showClat={showClat} />;
                })}
              </ul>
            ) : (
              <EmptyState title="Every chapter here is hidden" hint="Show the hidden chapters below to bring one back." />
            )}
          </section>

          {tucked.length > 0 && (
            <div>
              <Button variant="ghost" size="sm" onClick={() => setShowHidden(!showHidden)}>
                {showHidden ? "Hide" : "Show"} {tucked.length} hidden or out-of-syllabus chapter{tucked.length === 1 ? "" : "s"}
              </Button>
              {showHidden && (
                <ul className="mt-2 space-y-2">
                  {tucked.map((c) =>
                    c.inSyllabus ? (
                      <ChapterRow key={c.id} c={c} p={view.prog(c.id)} level="Low" starred={false} color={subject.color} showClat={false} />
                    ) : (
                      <li key={c.id} className="rounded-2xl border border-line bg-surface p-3 text-sm text-ink-soft">
                        <span className="font-bold">{shortTitle(c)}</span> · not in the CBSE 2026-27 syllabus, so it is left out of your plan.
                      </li>
                    ),
                  )}
                </ul>
              )}
            </div>
          )}
        </div>

        <div className="space-y-3">
          {(id === "history" || id === "geography") && <MapChecklist subject={id} />}
          {id === "english" && <EnglishPractice />}
          {id === "economics" && <EconomicsPractice />}
          {id === "polsci" && (
            <Card>
              <h2 className="font-extrabold">Good to know</h2>
              <p className="text-sm text-ink-soft">The map question comes from Politics in India since Independence, and Section D has a cartoon, a passage and a map item. Past papers are the best practice for these.</p>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}

export const SubjectView = whenReady(SubjectScreen);
