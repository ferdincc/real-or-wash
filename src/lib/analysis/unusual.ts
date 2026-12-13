import type { Pool } from "@/lib/coingecko/normalize";

/**
 * Transparent, rule-based unusual-activity detection.
 *
 * Each rule only fires when every number it needs was provided by CoinGecko.
 * Flags describe what the data shows ("unusual"), not whether something is
 * good, bad, risky or an opportunity. Thresholds are deliberately simple
 * and documented in the README so anyone can audit them.
 */

export const THRESHOLDS = {
  /** 24h volume divided by liquidity. */
  highTurnoverRatio: 5,
  /** Liquidity below this (USD) is flagged as thin. */
  thinLiquidityUsd: 10_000,
  /** Minimum 1h transactions before judging buy/sell balance. */
  imbalanceMinTxns: 50,
  /** Share of buys (or sells) in the last hour that counts as one-sided. */
  imbalanceShare: 0.75,
  /** Absolute 1h price change in percent. */
  priceMoveH1Pct: 25,
  /** 1h volume compared with the average hour of the last 24h. */
  volumeSurgeMultiple: 3,
  volumeSurgeMinH1Usd: 10_000,
  /** Pools younger than this (hours) with at least this much 24h volume. */
  newPoolMaxAgeHours: 24,
  newPoolMinVolumeUsd: 100_000,
} as const;

export type FlagId =
  | "HIGH_TURNOVER"
  | "THIN_LIQUIDITY"
  | "BUY_SELL_IMBALANCE"
  | "LARGE_PRICE_MOVE_1H"
  | "VOLUME_SURGE_1H"
  | "NEW_POOL_HIGH_VOLUME";

export interface Flag {
  id: FlagId;
  label: string;
  /** Human-readable explanation built only from the pool's actual numbers. */
  detail: string;
}

const usd = (n: number) =>
  n >= 1_000_000 ? `$${(n / 1_000_000).toFixed(2)}M` : n >= 1_000 ? `$${(n / 1_000).toFixed(1)}K` : `$${n.toFixed(0)}`;

export function detectUnusualActivity(pool: Pool, now: Date, t = THRESHOLDS): Flag[] {
  const flags: Flag[] = [];
  const liq = pool.liquidityUsd;
  const v24 = pool.volumeUsd.h24;
  const v1 = pool.volumeUsd.h1;

  if (liq !== null && liq > 0 && v24 !== null) {
    const ratio = v24 / liq;
    if (ratio >= t.highTurnoverRatio) {
      flags.push({
        id: "HIGH_TURNOVER",
        label: "High turnover",
        detail: `24h volume (${usd(v24)}) is ${ratio.toFixed(1)}× liquidity (${usd(liq)}).`,
      });
    }
  }

  if (liq !== null && liq < t.thinLiquidityUsd) {
    flags.push({
      id: "THIN_LIQUIDITY",
      label: "Thin liquidity",
      detail: `Liquidity is ${usd(liq)}, below ${usd(t.thinLiquidityUsd)}.`,
    });
  }

  const { buys, sells } = pool.txns.h1;
  if (buys !== null && sells !== null) {
    const total = buys + sells;
    if (total >= t.imbalanceMinTxns) {
      const buyShare = buys / total;
      const side = buyShare >= t.imbalanceShare ? "buys" : 1 - buyShare >= t.imbalanceShare ? "sells" : null;
      if (side) {
        const share = side === "buys" ? buyShare : 1 - buyShare;
        flags.push({
          id: "BUY_SELL_IMBALANCE",
          label: side === "buys" ? "Buy-heavy (1h)" : "Sell-heavy (1h)",
          detail: `${Math.round(share * 100)}% of ${total} transactions in the last hour were ${side} (${buys} buys / ${sells} sells).`,
        });
      }
    }
  }

  const ch1 = pool.priceChange.h1;
  if (ch1 !== null && Math.abs(ch1) >= t.priceMoveH1Pct) {
    flags.push({
      id: "LARGE_PRICE_MOVE_1H",
      label: "Large 1h price move",
      detail: `Price changed ${ch1 > 0 ? "+" : ""}${ch1.toFixed(1)}% in the last hour.`,
    });
  }

  if (v1 !== null && v24 !== null && v24 > 0 && v1 >= t.volumeSurgeMinH1Usd) {
    const avgHour = v24 / 24;
    const multiple = v1 / avgHour;
    if (multiple >= t.volumeSurgeMultiple) {
      flags.push({
        id: "VOLUME_SURGE_1H",
        label: "Volume surge (1h)",
        detail: `Last-hour volume (${usd(v1)}) is ${multiple.toFixed(1)}× the 24h hourly average (${usd(avgHour)}).`,
      });
    }
  }

  if (pool.createdAt && v24 !== null) {
    const created = Date.parse(pool.createdAt);
    if (Number.isFinite(created)) {
      const ageHours = (now.getTime() - created) / 3_600_000;
      if (ageHours >= 0 && ageHours < t.newPoolMaxAgeHours && v24 >= t.newPoolMinVolumeUsd) {
        flags.push({
          id: "NEW_POOL_HIGH_VOLUME",
          label: "New pool, high volume",
          detail: `Pool is ${ageHours.toFixed(1)}h old with ${usd(v24)} 24h volume.`,
        });
      }
    }
  }

  return flags;
}
