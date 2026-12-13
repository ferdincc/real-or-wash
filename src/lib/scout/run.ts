import "server-only";
import type { ApiError } from "@/lib/coingecko/client";
import type { Pool, TokenSafety } from "@/lib/coingecko/normalize";
import { getScoutCandidates, getTokenSafety, WSOL_MINT } from "@/lib/coingecko/solana";
import { SCOUT_RULES, scoutPool, sortResults, type ScoutResult, type ScoutRules } from "./rules";
import { cloneGroups } from "./reality";

/** Quote-side assets: when one of these is the base token, the new token is the quote. */
const COMMON_QUOTES = new Set([
  WSOL_MINT,
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
]);

/** The token the pool was launched for (not SOL/USDC/USDT). */
export function scoutedTokenAddress(pool: Pool): string | null {
  const base = pool.baseToken?.address ?? null;
  const quote = pool.quoteToken?.address ?? null;
  if (base && COMMON_QUOTES.has(base) && quote && !COMMON_QUOTES.has(quote)) return quote;
  return base;
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return out;
}

export interface ScoutOptions {
  maxAgeHours?: number;
  minLiquidityUsd?: number;
  minTxCount?: number;
  pages?: number;
}

export type ScoutRun =
  | {
      ok: true;
      fetchedAt: string;
      maxAgeHours: number;
      rules: ScoutRules;
      results: ScoutResult[];
      /** Tokens whose safety info could not be loaded (their checks show "unknown"). */
      tokenErrors: number;
    }
  | { ok: false; error: ApiError };

export async function runScout(opts: ScoutOptions = {}): Promise<ScoutRun> {
  const maxAgeHours = opts.maxAgeHours ?? 24;
  const rules: ScoutRules = { ...SCOUT_RULES, minLiquidityUsd: opts.minLiquidityUsd ?? SCOUT_RULES.minLiquidityUsd };

  const candidates = await getScoutCandidates({
    maxAgeHours,
    minTxCount: opts.minTxCount ?? 20,
    pages: opts.pages ?? 2,
    minReserveUsd: rules.minLiquidityUsd,
  });
  if (!candidates.ok) return candidates;

  const addresses = [...new Set(candidates.data.map(scoutedTokenAddress).filter((a): a is string => !!a))];
  const infos = await mapLimit(addresses, 8, async (a) => [a, await getTokenSafety(a)] as const);
  const byAddress = new Map<string, TokenSafety>();
  let tokenErrors = 0;
  for (const [a, res] of infos) {
    if (res.ok) byAddress.set(a, res.data);
    else tokenErrors++;
  }

  const now = new Date(candidates.fetchedAt);
  const results = candidates.data.map((pool) => {
    const addr = scoutedTokenAddress(pool);
    return scoutPool(pool, addr ? (byAddress.get(addr) ?? null) : null, now, rules);
  });

  const symbolOf = (r: ScoutResult) => r.token?.symbol ?? r.pool.baseToken?.symbol ?? null;
  const clones = cloneGroups(results.map((r) => ({ symbol: symbolOf(r), address: scoutedTokenAddress(r.pool) })));
  for (const r of results) {
    const n = clones.get((symbolOf(r) ?? "").trim().toUpperCase());
    if (n) r.clones = n - 1;
  }

  return { ok: true, fetchedAt: candidates.fetchedAt, maxAgeHours, rules, results: sortResults(results), tokenErrors };
}

export const AGE_OPTIONS = [6, 24, 72] as const;
export const LIQUIDITY_OPTIONS = [5_000, 10_000, 50_000] as const;

/** Parse ?age=&minLiq= (only listed values are accepted). */
export function parseScoutParams(sp: Record<string, string | string[] | undefined>): Required<Pick<ScoutOptions, "maxAgeHours" | "minLiquidityUsd">> {
  const age = Number(sp.age);
  const liq = Number(sp.minLiq);
  return {
    maxAgeHours: (AGE_OPTIONS as readonly number[]).includes(age) ? age : 24,
    minLiquidityUsd: (LIQUIDITY_OPTIONS as readonly number[]).includes(liq) ? liq : SCOUT_RULES.minLiquidityUsd,
  };
}
