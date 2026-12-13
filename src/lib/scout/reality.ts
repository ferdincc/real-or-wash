import type { Pool, TokenSafety } from "@/lib/coingecko/normalize";

/**
 * Reality score: how much of a new pool's activity looks organic.
 *
 * 0–100, built from five signals in CoinGecko pool and token data. Each signal
 * scores 0–1 and only counts when its inputs were reported; the score is the
 * weighted average of the known signals, and `coverage` says how much of the
 * total weight was known. Thresholds come from looking at real runs: in
 * wash-traded pools ~2,000 wallets buy, ~20 sell and almost nobody holds;
 * in organic pools sellers number in the thousands and trades are small.
 *
 * It describes activity, not quality or price direction.
 */

export const REALITY = {
  weights: {
    sellerBalance: 30,
    tradeSize: 20,
    holderRetention: 20,
    concentration: 20,
    devHolding: 10,
  },
  /** sellers / buyers (24h wallets): ≥ good is organic, ≤ bad looks one-sided. */
  sellerRatio: { good: 0.25, bad: 0.03 },
  /** Average USD per transaction (24h). */
  avgTradeUsd: { good: 150, bad: 1_000 },
  /** holders / unique traders (24h). */
  holderRetention: { good: 0.2, bad: 0.02 },
  /** Top 10 holders' share of supply (%). */
  top10Pct: { good: 40, bad: 90 },
  /** Developer wallet's share of supply (%). */
  devPct: { good: 5, bad: 50 },
  /** Average trade at or above this caps the score: retail does not trade like that in a day-old pool. */
  whaleTradeCapUsd: 10_000,
  whaleTradeCapScore: 15,
  /**
   * One-sided buying: many wallets buy and almost none sell. Seen again and
   * again in real runs (about 2,000 buyers, 12–32 sellers, different tokens),
   * so it caps the score even when holders or supply spread look fine.
   */
  oneSided: { minBuyers: 500, maxSellerRatio: 0.03, capScore: 25 },
  /** Below this coverage the tier is "Not enough data". */
  minCoverage: 0.5,
  /** Calling a pool organic needs more evidence than flagging it: below this, a high score is "Not enough data". */
  minCoverageOrganic: 0.7,
} as const;

export type SignalId = keyof typeof REALITY.weights;
export type RealityTier = "ORGANIC" | "MIXED" | "WASH" | "UNKNOWN";

export interface Signal {
  id: SignalId;
  label: string;
  weight: number;
  /** 0–1, or null when CoinGecko did not report the inputs. */
  score: number | null;
  /** The measured value, formatted, e.g. "0.01 sellers per buyer". */
  value: string;
  detail: string;
}

export interface Reality {
  /** 0–100, or null when no signal could be computed. */
  score: number | null;
  tier: RealityTier;
  /** Share of total weight that had data, 0–1. */
  coverage: number;
  signals: Signal[];
  /** Notes that changed the score, e.g. the whale-trade cap. */
  notes: string[];
  avgTradeUsd: number | null;
  /** True when the pool matches the one-sided buying pattern. Uses raw wallet counts only, not the score. */
  oneSided: boolean;
}

/** 1 at `good` or better, 0 at `bad` or worse, log-linear in between. */
function scaleLog(x: number, good: number, bad: number): number {
  if (good < bad) {
    // lower is better
    if (x <= good) return 1;
    if (x >= bad) return 0;
    return Math.log(bad / x) / Math.log(bad / good);
  }
  // higher is better
  if (x >= good) return 1;
  if (x <= bad) return 0;
  return Math.log(x / bad) / Math.log(good / bad);
}

/** Linear version for percentages. Lower is better. */
function scaleLin(x: number, good: number, bad: number): number {
  if (x <= good) return 1;
  if (x >= bad) return 0;
  return (bad - x) / (bad - good);
}

const usd = (n: number) =>
  n >= 1_000_000 ? `$${(n / 1_000_000).toFixed(2)}M` : n >= 1_000 ? `$${(n / 1_000).toFixed(1)}K` : `$${n.toFixed(0)}`;

export function isOneSided(pool: Pool, cfg = REALITY.oneSided): boolean {
  const { buyers, sellers } = pool.traders24h;
  return buyers !== null && sellers !== null && buyers >= cfg.minBuyers && sellers / buyers < cfg.maxSellerRatio;
}

export function realityOf(pool: Pool, token: TokenSafety | null, cfg = REALITY): Reality {
  const w = cfg.weights;
  const signals: Signal[] = [];
  const { buyers, sellers, unique } = pool.traders24h;

  // 1. Seller balance
  if (buyers !== null && sellers !== null && buyers > 0) {
    const ratio = sellers / buyers;
    signals.push({
      id: "sellerBalance",
      label: "Seller balance",
      weight: w.sellerBalance,
      score: scaleLog(Math.max(ratio, 1e-6), cfg.sellerRatio.good, cfg.sellerRatio.bad),
      value: `${sellers.toLocaleString("en-US")} sellers / ${buyers.toLocaleString("en-US")} buyers`,
      detail: `${ratio.toFixed(2)} selling wallets per buying wallet in 24h. Organic pools sit above ${cfg.sellerRatio.good}.`,
    });
  } else {
    signals.push({ id: "sellerBalance", label: "Seller balance", weight: w.sellerBalance, score: null, value: "—", detail: "24h buyer and seller wallets not reported." });
  }

  // 2. Trade size
  const tx = pool.txns.h24.buys !== null && pool.txns.h24.sells !== null ? pool.txns.h24.buys + pool.txns.h24.sells : null;
  const v24 = pool.volumeUsd.h24;
  const avgTradeUsd = tx && v24 !== null ? v24 / tx : null;
  signals.push(
    avgTradeUsd !== null
      ? {
          id: "tradeSize",
          label: "Average trade",
          weight: w.tradeSize,
          score: scaleLog(avgTradeUsd, cfg.avgTradeUsd.good, cfg.avgTradeUsd.bad),
          value: `${usd(avgTradeUsd)} per trade`,
          detail: `${usd(v24!)} over ${tx!.toLocaleString("en-US")} trades. Organic new pools average under ${usd(cfg.avgTradeUsd.good)}.`,
        }
      : { id: "tradeSize", label: "Average trade", weight: w.tradeSize, score: null, value: "—", detail: "24h volume or trade count not reported." },
  );

  // 3. Holder retention
  const holders = token?.holderCount ?? null;
  if (holders !== null && unique !== null && unique > 0) {
    const ratio = holders / unique;
    signals.push({
      id: "holderRetention",
      label: "Holder retention",
      weight: w.holderRetention,
      score: scaleLog(Math.max(ratio, 1e-6), cfg.holderRetention.good, cfg.holderRetention.bad),
      value: `${holders.toLocaleString("en-US")} holders / ${unique.toLocaleString("en-US")} traders`,
      detail: `${(ratio * 100).toFixed(1)}% of today's traders show up as holders.`,
    });
  } else {
    signals.push({ id: "holderRetention", label: "Holder retention", weight: w.holderRetention, score: null, value: "—", detail: "Holder count or unique traders not reported." });
  }

  // 4. Concentration
  const top10 = token?.top10HoldersPct ?? null;
  signals.push(
    top10 !== null
      ? {
          id: "concentration",
          label: "Supply spread",
          weight: w.concentration,
          score: scaleLin(top10, cfg.top10Pct.good, cfg.top10Pct.bad),
          value: `top 10 hold ${top10.toFixed(1)}%`,
          detail: "Includes pool and exchange wallets, so some concentration is normal.",
        }
      : { id: "concentration", label: "Supply spread", weight: w.concentration, score: null, value: "—", detail: "Holder distribution not reported yet." },
  );

  // 5. Developer holding
  const dev = token?.devHoldingPct ?? null;
  signals.push(
    dev !== null
      ? {
          id: "devHolding",
          label: "Developer holding",
          weight: w.devHolding,
          score: scaleLin(dev, cfg.devPct.good, cfg.devPct.bad),
          value: `${dev.toFixed(1)}% of supply`,
          detail: "Share of supply in the developer wallet.",
        }
      : { id: "devHolding", label: "Developer holding", weight: w.devHolding, score: null, value: "—", detail: "Developer holding not reported." },
  );

  const known = signals.filter((s) => s.score !== null);
  const totalWeight = signals.reduce((s, x) => s + x.weight, 0);
  const knownWeight = known.reduce((s, x) => s + x.weight, 0);
  const coverage = totalWeight ? knownWeight / totalWeight : 0;
  const notes: string[] = [];

  let score: number | null = knownWeight ? (100 * known.reduce((s, x) => s + x.weight * (x.score as number), 0)) / knownWeight : null;
  if (score !== null && avgTradeUsd !== null && avgTradeUsd >= cfg.whaleTradeCapUsd && score > cfg.whaleTradeCapScore) {
    score = cfg.whaleTradeCapScore;
    notes.push(`Capped at ${cfg.whaleTradeCapScore}: average trade of ${usd(avgTradeUsd)} in a new pool.`);
  }
  const oneSided = isOneSided(pool, cfg.oneSided);
  if (score !== null && oneSided && score > cfg.oneSided.capScore) {
    score = cfg.oneSided.capScore;
    notes.push(`Capped at ${cfg.oneSided.capScore}: one-sided buying, ${buyers!.toLocaleString("en-US")} wallets bought and ${sellers!.toLocaleString("en-US")} sold.`);
  }
  if (score !== null) score = Math.round(score);

  const tier: RealityTier =
    score === null || coverage < cfg.minCoverage ? "UNKNOWN" : score >= 70 ? (coverage >= cfg.minCoverageOrganic ? "ORGANIC" : "UNKNOWN") : score >= 40 ? "MIXED" : "WASH";

  return { score, tier, coverage, signals, notes, avgTradeUsd, oneSided };
}

export const TIER_LABEL: Record<RealityTier, string> = {
  ORGANIC: "Looks organic",
  MIXED: "Mixed signals",
  WASH: "Wash-trading signals",
  UNKNOWN: "Not enough data",
};

/** Symbols launched by more than one token address in the same run (copycats or clones). */
export function cloneGroups(items: { symbol: string | null; address: string | null }[]): Map<string, number> {
  const byName = new Map<string, Set<string>>();
  for (const { symbol, address } of items) {
    if (!symbol || !address) continue;
    const key = symbol.trim().toUpperCase();
    if (!byName.has(key)) byName.set(key, new Set());
    byName.get(key)!.add(address);
  }
  const out = new Map<string, number>();
  for (const [k, set] of byName) if (set.size > 1) out.set(k, set.size);
  return out;
}
