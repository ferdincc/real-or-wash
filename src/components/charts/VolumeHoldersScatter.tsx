"use client";

import Link from "next/link";
import { useState } from "react";
import type { RealityTier } from "@/lib/scout/reality";
import { TIER_ORDER, TIER_STYLE } from "@/lib/scout/tiers";
import { Marker, MarkerSwatch } from "./Marker";

export interface ScatterPoint {
  id: string;
  name: string;
  holders: number;
  volume: number;
  tier: RealityTier;
  score: number | null;
  href: string;
}

const W = 640;
const H = 340;
const M = { top: 16, right: 20, bottom: 40, left: 62 };
const PW = W - M.left - M.right;
const PH = H - M.top - M.bottom;

const short = (n: number) =>
  n >= 1e9 ? `${+(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${+(n / 1e3).toFixed(1)}K` : `${Math.round(n)}`;

function logScale(min: number, max: number, size: number, invert = false) {
  const lo = Math.log10(min);
  const hi = Math.log10(max);
  return (v: number) => {
    const t = (Math.log10(Math.max(v, min)) - lo) / (hi - lo || 1);
    // Rounded so server and browser render identical coordinates (log10 can differ in the last digits).
    return Math.round((invert ? size - t * size : t * size) * 100) / 100;
  };
}

function decades(min: number, max: number): number[] {
  const out: number[] = [];
  for (let e = Math.floor(Math.log10(min)); e <= Math.ceil(Math.log10(max)); e++) out.push(10 ** e);
  return out;
}

/**
 * 24h volume (y) against holder count (x), both log scale.
 * Wash-traded pools sit top-left: large volume, almost no holders.
 */
export function VolumeHoldersScatter({ points, washHolderLine, hidden }: { points: ScatterPoint[]; washHolderLine: number; hidden: number }) {
  const [hover, setHover] = useState<number | null>(null);
  if (points.length === 0) return <p className="text-sm text-zinc-500">No pools with holder data in this run.</p>;

  const xMin = 10 ** Math.floor(Math.log10(Math.max(1, Math.min(...points.map((p) => p.holders)))));
  const xMax = 10 ** Math.ceil(Math.log10(Math.max(...points.map((p) => p.holders)) + 1));
  const yMin = 10 ** Math.floor(Math.log10(Math.max(1, Math.min(...points.map((p) => p.volume)))));
  const yMax = 10 ** Math.ceil(Math.log10(Math.max(...points.map((p) => p.volume)) + 1));
  const x = logScale(xMin, xMax, PW);
  const y = logScale(yMin, yMax, PH, true);
  const washX = x(washHolderLine);
  const present = TIER_ORDER.filter((t) => points.some((p) => p.tier === t));
  const h = hover !== null ? points[hover] : null;

  return (
    <div>
      <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-300">
        {present.map((t) => (
          <span key={t} className="flex items-center gap-1.5">
            <MarkerSwatch tier={t} />
            {TIER_STYLE[t].label} ({points.filter((p) => p.tier === t).length})
          </span>
        ))}
      </div>
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Scatter of 24h volume against holder count, one mark per pool">
          <g transform={`translate(${M.left},${M.top})`}>
            {/* wash zone */}
            <rect x={0} y={0} width={Math.max(0, washX)} height={PH} fill="#dc3c3d" opacity={0.07} />
            <line x1={washX} x2={washX} y1={0} y2={PH} stroke="#dc3c3d" strokeOpacity={0.5} strokeDasharray="3 4" />
            <text x={washX - 6} y={12} textAnchor="end" className="fill-zinc-400 text-[11px]">
              under {washHolderLine} holders
            </text>

            {decades(yMin, yMax).map((v) => (
              <g key={`y${v}`}>
                <line x1={0} x2={PW} y1={y(v)} y2={y(v)} stroke="#27272a" />
                <text x={-8} y={y(v)} dy="0.32em" textAnchor="end" className="fill-zinc-500 text-[11px]">
                  ${short(v)}
                </text>
              </g>
            ))}
            {decades(xMin, xMax).map((v) => (
              <text key={`x${v}`} x={x(v)} y={PH + 18} textAnchor="middle" className="fill-zinc-500 text-[11px]">
                {short(v)}
              </text>
            ))}
            <line x1={0} x2={PW} y1={PH} y2={PH} stroke="#3f3f46" />
            <text x={PW / 2} y={PH + 34} textAnchor="middle" className="fill-zinc-400 text-[11px]">
              Holders (log scale)
            </text>
            <text transform={`translate(${-50},${PH / 2}) rotate(-90)`} textAnchor="middle" className="fill-zinc-400 text-[11px]">
              24h volume (log scale)
            </text>

            {points.map((p, i) => (
              <g key={p.id} opacity={hover === null || hover === i ? 1 : 0.35}>
                <Marker tier={p.tier} x={x(p.holders)} y={y(p.volume)} r={hover === i ? 7 : 5} />
              </g>
            ))}
            {/* hit targets, larger than the marks */}
            {points.map((p, i) => (
              <Link key={`hit${p.id}`} href={p.href}>
                <circle
                  cx={x(p.holders)}
                  cy={y(p.volume)}
                  r={12}
                  fill="transparent"
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover(null)}
                  onFocus={() => setHover(i)}
                  onBlur={() => setHover(null)}
                >
                  <title>{`${p.name}: $${short(p.volume)} volume, ${short(p.holders)} holders`}</title>
                </circle>
              </Link>
            ))}
          </g>
        </svg>
        {h && (
          <div
            className="pointer-events-none absolute z-10 w-52 -translate-x-1/2 -translate-y-full rounded-lg border border-zinc-700 bg-zinc-950/95 p-2.5 text-xs shadow-xl"
            style={{ left: `${((M.left + x(h.holders)) / W) * 100}%`, top: `${((M.top + y(h.volume)) / H) * 100 - 3}%` }}
          >
            <div className="truncate font-medium text-zinc-100">{h.name}</div>
            <div className="mt-1 flex items-center gap-1.5 text-zinc-300">
              <MarkerSwatch tier={h.tier} />
              {TIER_STYLE[h.tier].label}
              {h.score !== null && <span className="ml-auto tabular-nums text-zinc-100">{h.score}/100</span>}
            </div>
            <div className="mt-1 grid grid-cols-2 gap-x-2 tabular-nums text-zinc-400">
              <span>Volume 24h</span>
              <span className="text-right text-zinc-200">${short(h.volume)}</span>
              <span>Holders</span>
              <span className="text-right text-zinc-200">{h.holders.toLocaleString("en-US")}</span>
            </div>
            <div className="mt-1 text-[10px] text-zinc-500">Click to open the pool</div>
          </div>
        )}
      </div>
      {hidden > 0 && <p className="mt-1 text-[11px] text-zinc-500">{hidden} pool(s) without a reported holder count are not plotted.</p>}
    </div>
  );
}
