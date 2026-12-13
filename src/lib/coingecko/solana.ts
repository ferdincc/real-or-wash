import "server-only";
import { cgGet, type ApiResult } from "./client";
import { normalizePoolList, normalizeTokenInfo, toNum, type Pool, type TokenSafety } from "./normalize";
import type { RawOhlcv, RawPoolList, RawPoolSingle, RawSimpleTokenPrice, RawTokenInfo } from "./types";

export const NETWORK = "solana";

/** Wrapped SOL mint address. Used for the health check / first API call. */
export const WSOL_MINT = "So11111111111111111111111111111111111111112";

const POOL_INCLUDE = "base_token,quote_token,dex";

export type TrendingDuration = "5m" | "1h" | "6h" | "24h";

function mapPools(result: ApiResult<RawPoolList>): ApiResult<Pool[]> {
  if (!result.ok) return result;
  return { ok: true, data: normalizePoolList(result.data), fetchedAt: result.fetchedAt };
}

/** GET /onchain/networks/solana/trending_pools */
export async function getTrendingPools(duration: TrendingDuration = "24h"): Promise<ApiResult<Pool[]>> {
  const res = await cgGet<RawPoolList>(
    `/onchain/networks/${NETWORK}/trending_pools`,
    { include: POOL_INCLUDE, duration, page: 1 },
    60,
  );
  return mapPools(res);
}

/** GET /onchain/networks/solana/new_pools */
export async function getNewPools(): Promise<ApiResult<Pool[]>> {
  const res = await cgGet<RawPoolList>(`/onchain/networks/${NETWORK}/new_pools`, { include: POOL_INCLUDE, page: 1 }, 60);
  return mapPools(res);
}

export interface TokenPrice {
  address: string;
  priceUsd: number | null;
  change24h: number | null;
}

/** GET /onchain/simple/networks/solana/token_price/{address} — the builder kit's first call. */
export async function getTokenPrice(address: string): Promise<ApiResult<TokenPrice>> {
  const res = await cgGet<RawSimpleTokenPrice>(
    `/onchain/simple/networks/${NETWORK}/token_price/${encodeURIComponent(address)}`,
    { include_24hr_price_change: true },
    30,
  );
  if (!res.ok) return res;

  const attrs = res.data?.data?.attributes;
  // Response keys may be lower-cased; look up case-insensitively.
  const pick = (rec?: Record<string, unknown>) => {
    if (!rec) return undefined;
    const key = Object.keys(rec).find((k) => k.toLowerCase() === address.toLowerCase());
    return key ? rec[key] : undefined;
  };

  const priceUsd = toNum(pick(attrs?.token_prices));
  if (priceUsd === null) {
    return {
      ok: false,
      error: { code: "INVALID_RESPONSE", message: "CoinGecko returned no price for this token address." },
    };
  }
  return {
    ok: true,
    fetchedAt: res.fetchedAt,
    data: { address, priceUsd, change24h: toNum(pick(attrs?.h24_price_change_percentage)) },
  };
}

/* ---------- New-pool scout ---------- */

export interface ScoutCandidateQuery {
  /** Only pools created within this many hours. */
  maxAgeHours: number;
  /** Minimum 24h transactions, to skip pools nobody has traded yet. */
  minTxCount: number;
  /** Megafilter pages to read (20 pools each). */
  pages: number;
  /** Skip pools below this liquidity (USD) before screening. */
  minReserveUsd: number;
}

/**
 * GET /onchain/pools/megafilter (Analyst plan and up)
 * Newest Solana pools, most active first. Pre-filters only on age and activity:
 * the scout's own rules decide what to keep, so drops stay visible.
 */
export async function getScoutCandidates(q: ScoutCandidateQuery): Promise<ApiResult<Pool[]>> {
  const pages = Array.from({ length: q.pages }, (_, i) => i + 1);
  const results = await Promise.all(
    pages.map((page) =>
      cgGet<RawPoolList>(
        "/onchain/pools/megafilter",
        {
          networks: NETWORK,
          include: POOL_INCLUDE,
          sort: "h24_volume_usd_desc",
          pool_created_hour_max: q.maxAgeHours,
          tx_count_min: q.minTxCount,
          reserve_in_usd_min: q.minReserveUsd,
          page,
        },
        60,
      ),
    ),
  );
  const first = results[0];
  if (!first.ok) return first;
  const seen = new Set<string>();
  const pools: Pool[] = [];
  for (const r of results) {
    if (!r.ok) continue; // a later page failing still leaves page 1
    for (const p of normalizePoolList(r.data)) {
      if (seen.has(p.id)) continue;
      seen.add(p.id);
      pools.push(p);
    }
  }
  return { ok: true, data: pools, fetchedAt: first.fetchedAt };
}

/** GET /onchain/networks/solana/tokens/{address}/info (cached 10 min: safety fields change slowly). */
export async function getTokenSafety(address: string): Promise<ApiResult<TokenSafety>> {
  const res = await cgGet<RawTokenInfo>(`/onchain/networks/${NETWORK}/tokens/${encodeURIComponent(address)}/info`, {}, 600);
  if (!res.ok) return res;
  return { ok: true, fetchedAt: res.fetchedAt, data: normalizeTokenInfo(res.data, address) };
}

/** GET /onchain/networks/solana/pools/{address} */
export async function getPool(address: string): Promise<ApiResult<Pool>> {
  const res = await cgGet<RawPoolSingle>(`/onchain/networks/${NETWORK}/pools/${encodeURIComponent(address)}`, { include: POOL_INCLUDE }, 60);
  if (!res.ok) return res;
  const [pool] = normalizePoolList({ data: res.data?.data ? [res.data.data] : [], included: res.data?.included });
  if (!pool) return { ok: false, error: { code: "INVALID_RESPONSE", message: "CoinGecko returned no pool for this address." } };
  return { ok: true, data: pool, fetchedAt: res.fetchedAt };
}

export interface Candle {
  /** Unix seconds. */
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  /** Volume in USD. */
  v: number;
}

/** GET /onchain/networks/solana/pools/{address}/ohlcv/minute?aggregate=15: last 24h in 15-minute candles, oldest first. */
export async function getPoolCandles(address: string): Promise<ApiResult<Candle[]>> {
  const res = await cgGet<RawOhlcv>(
    `/onchain/networks/${NETWORK}/pools/${encodeURIComponent(address)}/ohlcv/minute`,
    { aggregate: 15, limit: 96, currency: "usd" },
    60,
  );
  if (!res.ok) return res;
  const list = res.data?.data?.attributes?.ohlcv_list ?? [];
  const candles = list
    .filter((r) => Array.isArray(r) && r.length >= 6 && r.every((n) => Number.isFinite(n)))
    .map(([t, o, h, l, c, v]) => ({ t, o, h, l, c, v }))
    .sort((a, b) => a.t - b.t);
  return { ok: true, data: candles, fetchedAt: res.fetchedAt };
}
