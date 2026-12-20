"use client";

import { useState } from "react";
import { SERIES, shortDate } from "@/lib/format";

interface Props {
  weekStarts: string[];
  weekly: { total: number; claude: number }[];
}

/** Barres empilées par semaine : commits co-écrits par Claude vs autres commits. */
export function ActivityChart({ weekStarts, weekly }: Props) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 560;
  const H = 200;
  const pad = { l: 28, r: 8, t: 12, b: 24 };
  const max = Math.max(4, ...weekly.map((w) => w.total));
  const niceMax = Math.ceil(max / 4) * 4;
  const innerW = W - pad.l - pad.r;
  const innerH = H - pad.t - pad.b;
  const slot = innerW / weekly.length;
  const bw = Math.min(28, slot * 0.62);
  const y = (v: number) => pad.t + innerH - (v / niceMax) * innerH;
  const ticks = [0, niceMax / 2, niceMax];

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label="Commits par semaine sur 12 semaines">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="var(--grid)" strokeWidth={1} />
            <text x={pad.l - 6} y={y(t) + 3} textAnchor="end" className="fill-[var(--text-3)] text-[11px] tabular-nums">
              {t}
            </text>
          </g>
        ))}
        {weekly.map((w, i) => {
          const x = pad.l + i * slot + (slot - bw) / 2;
          const human = w.total - w.claude;
          const yHumanTop = y(human);
          const yClaudeTop = y(w.total);
          const gap = human > 0 && w.claude > 0 ? 2 : 0;
          return (
            <g key={i} opacity={hover === null || hover === i ? 1 : 0.45}>
              {human > 0 && (
                <path
                  d={roundedTop(x, yHumanTop, bw, y(0) - yHumanTop, w.claude > 0 ? 0 : 4)}
                  style={{ fill: SERIES.human }}
                />
              )}
              {w.claude > 0 && (
                <path d={roundedTop(x, yClaudeTop, bw, yHumanTop - yClaudeTop - gap, 4)} style={{ fill: SERIES.claude }} />
              )}
              {(i % 2 === weekly.length % 2 || weekly.length < 8) && (
                <text x={x + bw / 2} y={H - 6} textAnchor="middle" className="fill-[var(--text-3)] text-[10px]">
                  {shortDate(weekStarts[i])}
                </text>
              )}
              <rect
                x={pad.l + i * slot}
                y={pad.t}
                width={slot}
                height={innerH}
                fill="transparent"
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
              />
            </g>
          );
        })}
      </svg>
      {hover !== null && (
        <div
          className="pointer-events-none absolute top-0 z-10 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-xs shadow-xl"
          style={{ left: `${((pad.l + hover * slot + slot / 2) / W) * 100}%`, transform: "translateX(-50%)" }}
        >
          <div className="font-medium text-[var(--text-1)]">Semaine du {shortDate(weekStarts[hover])}</div>
          <div className="mt-1 flex items-center gap-2 text-[var(--text-2)]">
            <span className="h-2 w-2 rounded-sm" style={{ background: SERIES.claude }} /> Avec Claude
            <span className="ml-auto tabular-nums text-[var(--text-1)]">{weekly[hover].claude}</span>
          </div>
          <div className="flex items-center gap-2 text-[var(--text-2)]">
            <span className="h-2 w-2 rounded-sm" style={{ background: SERIES.human }} /> Autres
            <span className="ml-auto tabular-nums text-[var(--text-1)]">{weekly[hover].total - weekly[hover].claude}</span>
          </div>
        </div>
      )}
    </div>
  );
}

function roundedTop(x: number, y: number, w: number, h: number, r: number) {
  if (h <= 0) return "";
  r = Math.min(r, h, w / 2);
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`;
}

export function Sparkline({ values, color }: { values: number[]; color: string }) {
  const W = 120;
  const H = 28;
  const max = Math.max(1, ...values);
  const step = W / (values.length - 1 || 1);
  const pts = values.map((v, i) => `${(i * step).toFixed(1)},${(H - 2 - (v / max) * (H - 4)).toFixed(1)}`);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-7 w-28" aria-hidden>
      <polyline points={`0,${H} ${pts.join(" ")} ${W},${H}`} fill={color} opacity={0.12} stroke="none" />
      <polyline points={pts.join(" ")} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
