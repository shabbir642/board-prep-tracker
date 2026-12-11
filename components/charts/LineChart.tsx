"use client";

// A small hand-written SVG line chart, loaded only on screens that show charts.

export interface LinePoint {
  label: string;
  value: number; // 0–100
}

export default function LineChart({
  points,
  target,
  color = "var(--primary)",
  height = 150,
  unit = "%",
  ariaLabel,
}: {
  points: LinePoint[];
  target?: number;
  color?: string;
  height?: number;
  unit?: string;
  ariaLabel: string;
}) {
  const W = 320;
  const H = height;
  const pad = { l: 30, r: 10, t: 12, b: 24 };
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const x = (i: number) => pad.l + (points.length <= 1 ? iw / 2 : (i * iw) / (points.length - 1));
  const y = (v: number) => pad.t + ih - (Math.max(0, Math.min(100, v)) / 100) * ih;
  const path = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`).join(" ");
  const summary = points.map((p) => `${p.label}: ${Math.round(p.value)}${unit}`).join(", ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`${ariaLabel}. ${summary || "No data yet"}${target ? `. Target ${target}${unit}` : ""}`}>
      {[0, 50, 100].map((g) => (
        <g key={g}>
          <line x1={pad.l} x2={W - pad.r} y1={y(g)} y2={y(g)} stroke="var(--line)" strokeWidth={1} />
          <text x={pad.l - 5} y={y(g) + 4} textAnchor="end" fontSize={10} fill="var(--ink-soft)">
            {g}
          </text>
        </g>
      ))}
      {target !== undefined && (
        <g>
          <line x1={pad.l} x2={W - pad.r} y1={y(target)} y2={y(target)} stroke="var(--accent)" strokeWidth={1.5} strokeDasharray="5 4" />
          <text x={W - pad.r} y={y(target) - 4} textAnchor="end" fontSize={10} fontWeight={700} fill="var(--accent)">
            target {target}
            {unit}
          </text>
        </g>
      )}
      {points.length > 1 && <path d={path} fill="none" stroke={color} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />}
      {points.map((p, i) => (
        <g key={i}>
          <circle cx={x(i)} cy={y(p.value)} r={4.5} fill={color} stroke="var(--surface)" strokeWidth={2} />
          {(points.length <= 8 || i === points.length - 1) && (
            <text x={x(i)} y={y(p.value) - 8} textAnchor="middle" fontSize={10} fontWeight={700} fill="var(--ink)">
              {Math.round(p.value)}
            </text>
          )}
          {(points.length <= 6 || i === 0 || i === points.length - 1) && (
            <text x={x(i)} y={H - 6} textAnchor={i === 0 && points.length > 1 ? "start" : i === points.length - 1 && points.length > 1 ? "end" : "middle"} fontSize={10} fill="var(--ink-soft)">
              {p.label}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}
