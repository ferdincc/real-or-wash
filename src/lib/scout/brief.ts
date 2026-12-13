import { REALITY, type RealityTier } from "./reality";
import type { ScoutResult, ScoutRules, Verdict } from "./rules";

export interface RunSummary {
  tiers: Record<RealityTier, number>;
  verdicts: Record<Verdict, number>;
  totalVolume: number;
  washVolume: number;
  organicVolume: number;
  /** Pools matching the one-sided buying pattern, and their share of 24h volume. */
  oneSided: { count: number; volume: number; volumeShare: number | null };
  /** Share of total 24h volume in pools with wash-trading signals, or null with no volume. */
  washVolumeShare: number | null;
  /** [symbol, distinct tokens] for symbols used by more than one token. */
  clones: [string, number][];
}

/** Counts and volume shares for one scout run. */
export function summarize(results: ScoutResult[]): RunSummary {
  const tiers: Record<RealityTier, number> = { ORGANIC: 0, MIXED: 0, WASH: 0, UNKNOWN: 0 };
  const verdicts: Record<Verdict, number> = { PASS: 0, WATCH: 0, DROP: 0 };
  let totalVolume = 0;
  let washVolume = 0;
  let organicVolume = 0;
  let oneSidedCount = 0;
  let oneSidedVolume = 0;
  const clones = new Map<string, number>();
  for (const r of results) {
    tiers[r.reality.tier]++;
    verdicts[r.verdict]++;
    const v = r.pool.volumeUsd.h24 ?? 0;
    totalVolume += v;
    if (r.reality.tier === "WASH") washVolume += v;
    if (r.reality.tier === "ORGANIC") organicVolume += v;
    if (r.reality.oneSided) {
      oneSidedCount++;
      oneSidedVolume += v;
    }
    const sym = (r.token?.symbol ?? r.pool.baseToken?.symbol ?? "").trim().toUpperCase();
    if (sym && r.clones > 0) clones.set(sym, r.clones + 1);
  }
  return {
    tiers,
    verdicts,
    totalVolume,
    washVolume,
    organicVolume,
    oneSided: { count: oneSidedCount, volume: oneSidedVolume, volumeShare: totalVolume > 0 ? oneSidedVolume / totalVolume : null },
    washVolumeShare: totalVolume > 0 ? washVolume / totalVolume : null,
    clones: [...clones.entries()].sort((a, b) => b[1] - a[1]),
  };
}

/**
 * Plain-text daily brief, built only from the scout results.
 * Ready to paste into Telegram, Discord or X. Deterministic: same input, same text.
 */

export interface BriefInput {
  results: ScoutResult[];
  fetchedAt: string;
  maxAgeHours: number;
  rules: ScoutRules;
  /** Base URL of the app, for links back to the scout (optional). */
  appUrl?: string;
}

const usd = (n: number | null) =>
  n === null
    ? "—"
    : n >= 1_000_000
      ? `$${(n / 1_000_000).toFixed(2)}M`
      : n >= 1_000
        ? `$${(n / 1_000).toFixed(1)}K`
        : `$${n.toFixed(0)}`;

const age = (h: number | null) => (h === null ? "age —" : h < 1 ? `${Math.max(1, Math.round(h * 60))}m old` : `${Math.round(h)}h old`);

function utcStamp(iso: string): string {
  const d = new Date(iso);
  const date = d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
  return `${date}, ${time} UTC`;
}

function poolLine(r: ScoutResult, i: number): string {
  const p = r.pool;
  const parts = [`liq ${usd(p.liquidityUsd)}`, `vol 24h ${usd(p.volumeUsd.h24)}`, age(r.ageHours)];
  if (r.token?.gtScore != null) parts.push(`GT ${r.token.gtScore.toFixed(0)}`);
  if (r.token?.top10HoldersPct != null) parts.push(`top-10 ${r.token.top10HoldersPct.toFixed(0)}%`);
  if (r.reality.score !== null) parts.push(`reality ${r.reality.score}/100`);
  return `${i + 1}. ${p.name}${p.dex ? ` (${p.dex})` : ""}: ${parts.join(", ")}`;
}

export function countBy<T extends string>(items: T[]): [T, number][] {
  const m = new Map<T, number>();
  for (const x of items) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

export function buildBrief({ results, fetchedAt, maxAgeHours, rules, appUrl }: BriefInput): string {
  const pass = results.filter((r) => r.verdict === "PASS");
  const watch = results.filter((r) => r.verdict === "WATCH");
  const drop = results.filter((r) => r.verdict === "DROP");
  const lines: string[] = [];

  lines.push(`Solana new-pool scout · ${utcStamp(fetchedAt)}`);
  lines.push(`Screened ${results.length} pools created in the last ${maxAgeHours}h (most active first). Data: CoinGecko API.`);
  const sum = summarize(results);
  if (sum.oneSided.volumeShare !== null) {
    lines.push(
      `One-sided buying (under ${REALITY.oneSided.maxSellerRatio * 100} sellers per 100 buyers) in ${sum.oneSided.count} pools, carrying ${Math.round(sum.oneSided.volumeShare * 100)}% of the ${usd(sum.totalVolume)} traded.`,
    );
  }
  if (sum.washVolumeShare !== null) {
    lines.push(`Wash-trading signals in ${sum.tiers.WASH} pools, carrying ${Math.round(sum.washVolumeShare * 100)}% of volume. ${sum.tiers.ORGANIC} look organic.`);
  }
  lines.push(`Safety: PASS ${pass.length} · WATCH ${watch.length} · DROP ${drop.length}`);

  if (drop.length > 0) {
    const top = countBy(drop.flatMap((r) => r.reasons)).slice(0, 4);
    lines.push("", `Dropped for: ${top.map(([label, n]) => `${label} (${n})`).join(", ")}`);
  }

  lines.push("", "Passed every check:");
  if (pass.length === 0) lines.push("None this run.");
  else pass.slice(0, 5).forEach((r, i) => lines.push(poolLine(r, i)));

  if (watch.length > 0) {
    lines.push("", "Worth a look, with caveats:");
    watch.slice(0, 3).forEach((r, i) => lines.push(`${poolLine(r, i)} | ${r.reasons.slice(0, 3).join("; ")}`));
  }

  lines.push(
    "",
    `Rules: drop if liquidity < ${usd(rules.minLiquidityUsd)}, mint or freeze authority live, fewer than ${rules.minHolders} holders, top-10 holders > ${rules.maxTop10HoldersPct}% or developer > ${rules.maxDevHoldingPct}% of supply. Missing data means WATCH, never PASS.`,
  );
  if (appUrl) lines.push(`Full list: ${appUrl.replace(/\/$/, "")}/scout`);
  lines.push("Informational only. Not financial advice.");
  return lines.join("\n");
}
