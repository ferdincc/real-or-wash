"use client";

import { useState } from "react";

export interface CandlePoint {
  t: number;
  c: number;
  v: number;
}

const W = 720;
const PH = 200; // price panel
const VH = 70; // volume panel
const GAP = 14;
const M = { top: 10, right: 16, bottom: 26, left: 64 };
const IW = W - M.left - M.right;
const H = M.top + PH + GAP + VH + M.bottom;
const r2 = (n: number) => Math.round(n * 100) / 100;

const SUB = "₀₁₂₃₄₅₆₇₈₉";

/** Compact price: "$0.0₅453" for tiny values (5 zeros after the point), so labels fit. */
function price(n: number, sig = 3): string {
  if (n === 0) return "$0";
  if (Math.abs(n) >= 1) return `$${n.toFixed(Math.max(2, sig - 2))}`;
  const zeros = Math.ceil(-Math.log10(Math.abs(n))) - 1; // zeros right after the decimal point
  if (zeros >= 4) {
    const digits = Math.round(Math.abs(n) * 10 ** (zeros + sig)).toString().slice(0, sig);
    return `$0.0${String(zeros).split("").map((d) => SUB[+d]).join("")}${digits}`;
  }
  return `$${Number(n.toPrecision(sig))}`;
}

/** Labels for the y ticks, with enough digits that no two read the same. */
function tickLabels(values: number[]): string[] {
  for (let sig = 3; sig <= 7; sig++) {
    const labels = values.map((v) => price(v, sig));
    if (new Set(labels).size === labels.length) return labels;
  }
  return values.map((v) => price(v, 7));
}

function usdShort(n: number): string {
  return n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${n.toFixed(0)}`;
}
function hhmm(t: number): string {
  const d = new Date(t * 1000);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}

/**
 * Close price (line) and USD volume (bars) on a shared time axis, as two
 * panels with their own y-scales (never one chart with two y-axes).
 * Times are UTC so server and browser render the same labels.
 */
export function PriceVolumeChart({ candles }: { candles: CandlePoint[] }) {
  const [hover, setHover] = useState<number | null>(null);
  if (candles.length < 2) return <p className="text-sm text-zinc-500">Not enough trading history for a chart yet.</p>;

  const t0 = candles[0].t;
  const t1 = candles[candles.length - 1].t;
  const x = (t: number) => r2(((t - t0) / (t1 - t0 || 1)) * IW);
  const cMin = Math.min(...candles.map((c) => c.c));
  const cMax = Math.max(...candles.map((c) => c.c));
  const pad = (cMax - cMin) * 0.08 || cMax * 0.05 || 1;
  const lo = Math.max(0, cMin - pad);
  const hi = cMax + pad;
  const y = (v: number) => r2(PH - ((v - lo) / (hi - lo)) * PH);
  const vMax = Math.max(...candles.map((c) => c.v), 1);
  const vy = (v: number) => r2(VH - (v / vMax) * VH);
  const barW = Math.max(1, IW / candles.length - 2);

  const line = candles.map((c, i) => `${i ? "L" : "M"}${x(c.t)} ${y(c.c)}`).join("");
  const area = `${line}L${x(t1)} ${PH}L${x(t0)} ${PH}Z`;
  const up = candles[candles.length - 1].c >= candles[0].c;
  const stroke = up ? "#34d399" : "#fb7185";
  const yTicks = [lo + (hi - lo) * 0.15, lo + (hi - lo) * 0.5, lo + (hi - lo) * 0.85];
  const yLabels = tickLabels(yTicks);
  const xTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => candles[Math.round(f * (candles.length - 1))].t);
  const h = hover !== null ? candles[hover] : null;

  function onMove(e: React.MouseEvent<SVGRectElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const fx = (e.clientX - rect.left) / rect.width;
    const t = t0 + fx * (t1 - t0);
    let best = 0;
    for (let i = 1; i < candles.length; i++) if (Math.abs(candles[i].t - t) < Math.abs(candles[best].t - t)) best = i;
    setHover(best);
  }

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Price and volume, last 24 hours, 15-minute candles">
        <defs>
          <linearGradient id="pv-area" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={stroke} stopOpacity={0.25} />
            <stop offset="100%" stopColor={stroke} stopOpacity={0} />
          </linearGradient>
        </defs>
        <g transform={`translate(${M.left},${M.top})`}>
          {yTicks.map((v, i) => (
            <g key={v}>
              <line x1={0} x2={IW} y1={y(v)} y2={y(v)} stroke="#27272a" />
              <text x={-8} y={y(v)} dy="0.32em" textAnchor="end" className="fill-zinc-500 text-[11px]">
                {yLabels[i]}
              </text>
            </g>
          ))}
          <path d={area} fill="url(#pv-area)" />
          <path d={line} fill="none" stroke={stroke} strokeWidth={2} strokeLinejoin="round" />

          <g transform={`translate(0,${PH + GAP})`}>
            <text x={-8} y={8} textAnchor="end" className="fill-zinc-500 text-[11px]">
              {usdShort(vMax)}
            </text>
            <text x={-8} y={VH} textAnchor="end" className="fill-zinc-600 text-[10px]">
              vol
            </text>
            {candles.map((c, i) => (
              <rect key={c.t} x={r2(x(c.t) - barW / 2)} y={vy(c.v)} width={r2(barW)} height={r2(VH - vy(c.v))} rx={1} fill={hover === i ? "#a1a1aa" : "#52525b"} />
            ))}
            <line x1={0} x2={IW} y1={VH} y2={VH} stroke="#3f3f46" />
            {xTicks.map((t, i) => (
              <text key={i} x={x(t)} y={VH + 18} textAnchor={i === 0 ? "start" : i === xTicks.length - 1 ? "end" : "middle"} className="fill-zinc-500 text-[11px]">
                {hhmm(t)}
              </text>
            ))}
          </g>

          {h && (
            <g pointerEvents="none">
              <line x1={x(h.t)} x2={x(h.t)} y1={0} y2={PH + GAP + VH} stroke="#a1a1aa" strokeDasharray="2 3" />
              <circle cx={x(h.t)} cy={y(h.c)} r={4.5} fill={stroke} stroke="#09090b" strokeWidth={2} />
            </g>
          )}
          <rect x={0} y={0} width={IW} height={PH + GAP + VH} fill="transparent" onMouseMove={onMove} onMouseLeave={() => setHover(null)} />
        </g>
      </svg>
      {h && (
        <div
          className="pointer-events-none absolute top-2 z-10 -translate-x-1/2 rounded-lg border border-zinc-700 bg-zinc-950/95 px-2.5 py-1.5 text-xs shadow-xl"
          style={{ left: `${((M.left + x(h.t)) / W) * 100}%` }}
        >
          <div className="text-zinc-400">{hhmm(h.t)} UTC</div>
          <div className="tabular-nums text-zinc-100">Close {price(h.c, 4)}</div>
          <div className="tabular-nums text-zinc-300">Volume {usdShort(h.v)}</div>
        </div>
      )}
    </div>
  );
}
