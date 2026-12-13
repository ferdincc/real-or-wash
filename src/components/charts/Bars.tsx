import type { Reality, RealityTier } from "@/lib/scout/reality";
import { TIER_ORDER, TIER_STYLE } from "@/lib/scout/tiers";
import { MarkerSwatch } from "./Marker";

/** One 100% bar split by tier, with a 2px gap between segments and labels below. */
export function TierBar({ counts, unit = "pools" }: { counts: Record<RealityTier, number>; unit?: string }) {
  const total = TIER_ORDER.reduce((s, t) => s + counts[t], 0);
  if (total === 0) return null;
  const present = TIER_ORDER.filter((t) => counts[t] > 0);
  return (
    <div>
      <div className="flex h-3 w-full gap-0.5 overflow-hidden rounded" role="img" aria-label={present.map((t) => `${TIER_STYLE[t].label} ${counts[t]}`).join(", ")}>
        {present.map((t) => (
          <div key={t} className="h-full first:rounded-l last:rounded-r" style={{ width: `${(counts[t] / total) * 100}%`, background: TIER_STYLE[t].color }} title={`${TIER_STYLE[t].label}: ${counts[t]} ${unit}`} />
        ))}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-300">
        {present.map((t) => (
          <li key={t} className="flex items-center gap-1.5">
            <MarkerSwatch tier={t} />
            {TIER_STYLE[t].short} <span className="tabular-nums text-zinc-100">{counts[t]}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Horizontal bars, one series: how many pools each drop reason removed. */
export function ReasonBars({ items }: { items: [string, number][] }) {
  if (items.length === 0) return <p className="text-sm text-zinc-500">No pool failed a hard check in this run.</p>;
  const max = Math.max(...items.map(([, n]) => n));
  return (
    <ul className="space-y-2">
      {items.map(([label, n]) => (
        <li key={label} className="grid grid-cols-[9.5rem_1fr_2rem] items-center gap-2 text-xs" title={`${label}: ${n} pools`}>
          <span className="truncate text-zinc-300">{label}</span>
          <span className="h-2.5 rounded-r bg-zinc-800/60">
            <span className="block h-full rounded-r" style={{ width: `${(n / max) * 100}%`, background: "#338ced" }} />
          </span>
          <span className="text-right tabular-nums text-zinc-100">{n}</span>
        </li>
      ))}
    </ul>
  );
}

/** Score meter: 0–100 track with the tier's marker color, plus its label. */
export function RealityMeter({ reality, compact = false }: { reality: Reality; compact?: boolean }) {
  const s = TIER_STYLE[reality.tier];
  const pct = reality.score ?? 0;
  return (
    <div className={compact ? "w-28" : "w-full"}>
      <div className="flex items-baseline justify-between gap-2">
        <span className={`flex items-center gap-1 text-xs ${s.text}`}>
          <MarkerSwatch tier={reality.tier} />
          {compact ? s.short : s.label}
        </span>
        <span className="tabular-nums text-sm font-semibold text-zinc-100">{reality.score ?? "—"}</span>
      </div>
      <div className="mt-1 h-1.5 w-full rounded-full bg-zinc-800">
        {reality.score !== null && <div className="h-full rounded-full" style={{ width: `${Math.max(pct, 3)}%`, background: s.color }} />}
      </div>
      {!compact && reality.coverage < 1 && (
        <div className="mt-1 text-[11px] text-zinc-500">Based on {Math.round(reality.coverage * 100)}% of signals; the rest were not reported.</div>
      )}
    </div>
  );
}

/** The five signals as small bars, for the detail view. */
export function SignalBars({ reality }: { reality: Reality }) {
  return (
    <ul className="space-y-2.5">
      {reality.signals.map((sig) => (
        <li key={sig.id} className="text-xs">
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-medium text-zinc-200">
              {sig.label} <span className="font-normal text-zinc-600">· weight {sig.weight}</span>
            </span>
            <span className="tabular-nums text-zinc-300">{sig.value}</span>
          </div>
          <div className="mt-1 h-1.5 w-full rounded-full bg-zinc-800">
            {sig.score !== null && (
              <div className="h-full rounded-full bg-sky-400" style={{ width: `${Math.max(sig.score * 100, 2)}%` }} />
            )}
          </div>
          <div className="mt-0.5 text-[11px] text-zinc-500">{sig.score === null ? `Not scored: ${sig.detail}` : sig.detail}</div>
        </li>
      ))}
    </ul>
  );
}
