"use client";

// Stacked bars (e.g. hours per day split by subject). Hand-written SVG, loaded on demand.

export interface BarDay {
  label: string;
  parts: { color: string; value: number; name: string }[];
  /** Optional marker drawn as a tick, e.g. target hours. */
  marker?: number;
}

export default function StackedBars({ days, max, unit = "h", height = 160, ariaLabel }: { days: BarDay[]; max?: number; unit?: string; height?: number; ariaLabel: string }) {
  const W = 320;
  const H = height;
  const pad = { l: 26, r: 6, t: 10, b: 22 };
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const totals = days.map((d) => d.parts.reduce((n, p) => n + p.value, 0));
  const top = Math.max(1, max ?? 0, ...totals, ...days.map((d) => d.marker ?? 0));
  const bw = iw / Math.max(1, days.length);
  const y = (v: number) => pad.t + ih - (v / top) * ih;
  const summary = days.map((d, i) => `${d.label}: ${Math.round(totals[i] * 10) / 10}${unit}`).join(", ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`${ariaLabel}. ${summary}`}>
      {[0, top / 2, top].map((g, i) => (
        <g key={i}>
          <line x1={pad.l} x2={W - pad.r} y1={y(g)} y2={y(g)} stroke="var(--line)" strokeWidth={1} />
          <text x={pad.l - 4} y={y(g) + 4} textAnchor="end" fontSize={10} fill="var(--ink-soft)">
            {Math.round(g * 10) / 10}
          </text>
        </g>
      ))}
      {days.map((d, i) => {
        let acc = 0;
        return (
          <g key={i}>
            {d.parts.map((p, j) => {
              const y0 = y(acc + p.value);
              const h = y(acc) - y0;
              acc += p.value;
              return h > 0 ? <rect key={j} x={pad.l + i * bw + bw * 0.18} y={y0} width={bw * 0.64} height={h} fill={p.color} rx={1.5} /> : null;
            })}
            {d.marker !== undefined && <line x1={pad.l + i * bw + bw * 0.08} x2={pad.l + (i + 1) * bw - bw * 0.08} y1={y(d.marker)} y2={y(d.marker)} stroke="var(--accent)" strokeWidth={1.5} />}
            {(days.length <= 7 || i % 2 === 0) && (
              <text x={pad.l + i * bw + bw / 2} y={H - 6} textAnchor="middle" fontSize={9.5} fill="var(--ink-soft)">
                {d.label}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
